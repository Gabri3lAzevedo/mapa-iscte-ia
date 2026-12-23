// js/mapRenderer.js — Motor SVG 2D vetorial com Pan/Zoom/Pinch, POIs e Rota Animada

const SVG_NS = "http://www.w3.org/2000/svg";

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = text;
  return node;
}

function pointsAttr(pts) {
  return pts.map(([x, y]) => `${x},${y}`).join(" ");
}

const POI_GLYPHS = {
  wc: "WC",
  food: "🍽",
  microwave: "♨",
  quiet_study: "📖",
  group_study: "👥",
  power_outlets: "⚡",
  printer: "🖨",
  elevator: "↕",
  stairs: "▤",
  bridge: "⇄",
  outdoor_link: "↗",
  entrance: "→",
  atm: "€",
  info: "i",
};

export class MapRenderer {
  constructor(svgEl, { onSelectRoom, onSelectPoi } = {}) {
    this.svg = svgEl;
    this.onSelectRoom = onSelectRoom || (() => {});
    this.onSelectPoi = onSelectPoi || (() => {});

    this.floor = null;
    this.baseBox = { x: 0, y: 0, w: 1000, h: 700 };
    this.viewBox = { x: 0, y: 0, w: 1000, h: 700 };
    this.selectedId = null;
    this.activeFilter = null;
    this.route = null;
    this.animFrame = null;

    // Estado de gestos (rato + pinch-to-zoom)
    this.pointers = new Map();
    this.panStart = null;
    this.pinchStart = null;
    this.movedDistance = 0;

    this.initLayers();
    this.bindInteractions();
  }

  initLayers() {
    this.svg.innerHTML = "";
    this.defs = el("defs");
    this.svg.appendChild(this.defs);

    this.layerOutline = el("g", { class: "layer-outline" });
    this.layerCorridors = el("g", { class: "layer-corridors" });
    this.layerRooms = el("g", { class: "layer-rooms" });
    this.layerConnectors = el("g", { class: "layer-connectors" });
    this.layerPois = el("g", { class: "layer-pois" });
    this.layerRoute = el("g", { class: "layer-route" });

    this.svg.append(
      this.layerOutline,
      this.layerCorridors,
      this.layerRooms,
      this.layerConnectors,
      this.layerPois,
      this.layerRoute
    );
  }

  isReducedMotion() {
    return (
      document.documentElement.dataset.motion === "reduced" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  renderFloor(floor, { resetView = true } = {}) {
    this.floor = floor;
    const pad = 28;
    this.baseBox = {
      x: -pad,
      y: -pad,
      w: floor.viewBox.width + pad * 2,
      h: floor.viewBox.height + pad * 2,
    };

    this.layerOutline.innerHTML = "";
    this.layerCorridors.innerHTML = "";
    this.layerRooms.innerHTML = "";
    this.layerConnectors.innerHTML = "";
    this.layerPois.innerHTML = "";

    // Contorno do edifício e pátios interiores
    if (floor.outline?.length) {
      this.layerOutline.appendChild(
        el("polygon", { class: "building-outline", points: pointsAttr(floor.outline) })
      );
    }
    for (const cy of floor.courtyards || []) {
      this.layerOutline.appendChild(
        el("polygon", { class: "building-courtyard", points: pointsAttr(cy) })
      );
    }

    // Eixos visuais dos corredores
    for (const poly of floor.corridorVisuals || []) {
      this.layerCorridors.appendChild(
        el("polyline", { class: "corridor-line", points: pointsAttr(poly) })
      );
    }

    // Salas
    for (const room of floor.rooms || []) {
      const g = el("g", {
        class: `room-group room-type-${room.type}`,
        "data-room-id": room.id,
        tabindex: "0",
        role: "button",
        "aria-label": `${room.name} (${room.code})`,
      });
      g.appendChild(el("polygon", { class: "room-poly", points: pointsAttr(room.polygon) }));

      const [lx, ly] = room.labelPos || [0, 0];
      const shortLabel = room.code.length <= 10 ? room.code : room.name.slice(0, 14);
      const label = el("text", { class: "room-label", x: lx, y: ly }, shortLabel);
      g.appendChild(label);

      g.addEventListener("click", (ev) => {
        if (this.movedDistance > 6) return;
        ev.stopPropagation();
        this.onSelectRoom(room);
      });
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          this.onSelectRoom(room);
        }
      });

      this.layerRooms.appendChild(g);
    }

    // Conectores (elevadores, escadas, passadiços, entradas)
    for (const conn of floor.connectors || []) {
      const [x, y] = conn.pos;
      const g = el("g", {
        class: `connector-badge conn-${conn.kind}`,
        transform: `translate(${x}, ${y})`,
      });
      g.appendChild(el("title", {}, conn.label));
      g.appendChild(el("circle", { r: 12, class: "connector-circle" }));
      g.appendChild(el("text", { class: "connector-glyph", y: 4 }, POI_GLYPHS[conn.kind] || "•"));
      this.layerConnectors.appendChild(g);
    }

    // POIs
    for (const poi of floor.pois || []) {
      const [x, y] = poi.pos;
      const g = el("g", {
        class: `poi-marker poi-cat-${poi.category}`,
        "data-poi-id": poi.id,
        transform: `translate(${x}, ${y})`,
        tabindex: "0",
        role: "button",
        "aria-label": poi.name,
      });
      g.appendChild(el("title", {}, poi.name));
      g.appendChild(el("circle", { r: 11, class: "poi-circle" }));
      g.appendChild(el("text", { class: "poi-glyph", y: 4 }, POI_GLYPHS[poi.category] || "•"));
      g.addEventListener("click", (ev) => {
        if (this.movedDistance > 6) return;
        ev.stopPropagation();
        this.onSelectPoi(poi);
      });
      this.layerPois.appendChild(g);
    }

    if (resetView) {
      this.setViewBox(this.baseBox, false);
    }
    this.applyHighlights();
    this.renderRouteOverlay();
  }

  setSelected(id) {
    this.selectedId = id;
    this.applyHighlights();
  }

  setFilter(category) {
    this.activeFilter = category;
    this.applyHighlights();
  }

  applyHighlights() {
    if (!this.floor) return;
    const f = this.activeFilter;

    for (const g of this.layerRooms.querySelectorAll(".room-group")) {
      const rid = g.getAttribute("data-room-id");
      const room = this.floor.rooms.find((r) => r.id === rid);
      const isSelected = rid === this.selectedId;
      g.classList.toggle("is-selected", isSelected);

      if (f) {
        const match =
          room?.tags?.includes(f) ||
          (f === "food" && room?.type === "food") ||
          (f === "quiet_study" && (room?.type === "library" || room?.type === "study"));
        g.classList.toggle("is-filter-match", Boolean(match));
        g.classList.toggle("is-dimmed", !match && !isSelected);
      } else {
        g.classList.remove("is-filter-match", "is-dimmed");
      }
    }

    for (const g of this.layerPois.querySelectorAll(".poi-marker")) {
      const pid = g.getAttribute("data-poi-id");
      const poi = this.floor.pois.find((p) => p.id === pid);
      const isSelected = pid === this.selectedId;
      g.classList.toggle("is-selected", isSelected);
      if (f) {
        const match = poi?.category === f;
        g.classList.toggle("is-filter-match", Boolean(match));
        g.classList.toggle("is-dimmed", !match && !isSelected);
      } else {
        g.classList.remove("is-filter-match", "is-dimmed");
      }
    }

    for (const g of this.layerConnectors.querySelectorAll(".connector-badge")) {
      if (f === "elevator") {
        const match = g.classList.contains("conn-elevator");
        g.classList.toggle("is-filter-match", match);
        g.classList.toggle("is-dimmed", !match);
      } else {
        g.classList.remove("is-filter-match", "is-dimmed");
      }
    }
  }

  setRoute(route) {
    this.route = route;
    this.renderRouteOverlay();
  }

  renderRouteOverlay() {
    this.layerRoute.innerHTML = "";
    if (!this.route || !this.floor) return;

    const matchingSegs = this.route.segments.filter((s) => s.floorId === this.floor.id);
    if (matchingSegs.length === 0) return;

    const firstNodeId = this.route.path[0];
    const lastNodeId = this.route.path[this.route.path.length - 1];

    for (const seg of matchingSegs) {
      if (seg.points.length >= 2) {
        const pts = pointsAttr(seg.points);
        this.layerRoute.appendChild(el("polyline", { class: "route-glow", points: pts }));
        const line = el("polyline", { class: "route-line", points: pts });
        this.layerRoute.appendChild(line);

        if (!this.isReducedMotion()) {
          const totalLen = line.getTotalLength ? line.getTotalLength() : 600;
          line.style.strokeDasharray = `${totalLen}`;
          line.style.strokeDashoffset = `${totalLen}`;
          requestAnimationFrame(() => {
            line.style.transition = "stroke-dashoffset 650ms cubic-bezier(0.25, 1, 0.5, 1)";
            line.style.strokeDashoffset = "0";
          });
        }
      }

      // Marcadores de início/fim ou transição de piso/edifício
      const startPt = seg.points[0];
      const endPt = seg.points[seg.points.length - 1];
      const segStartNid = seg.nodeIds[0];
      const segEndNid = seg.nodeIds[seg.nodeIds.length - 1];

      this.layerRoute.appendChild(
        el("circle", {
          cx: startPt[0],
          cy: startPt[1],
          r: segStartNid === firstNodeId ? 9 : 7,
          class: segStartNid === firstNodeId ? "route-pin-start" : "route-pin-transfer",
        })
      );
      this.layerRoute.appendChild(
        el("circle", {
          cx: endPt[0],
          cy: endPt[1],
          r: segEndNid === lastNodeId ? 10 : 7,
          class: segEndNid === lastNodeId ? "route-pin-end" : "route-pin-transfer",
        })
      );
    }
  }

  setViewBox(box, animate = true) {
    if (this.animFrame) {
      cancelAnimationFrame(this.animFrame);
      this.animFrame = null;
    }

    const clamped = this.clampViewBox(box);
    if (!animate || this.isReducedMotion()) {
      this.viewBox = clamped;
      this.applyViewBox();
      return;
    }

    const start = { ...this.viewBox };
    const startTime = performance.now();
    const duration = 260;

    const tick = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.viewBox = {
        x: start.x + (clamped.x - start.x) * ease,
        y: start.y + (clamped.y - start.y) * ease,
        w: start.w + (clamped.w - start.w) * ease,
        h: start.h + (clamped.h - start.h) * ease,
      };
      this.applyViewBox();
      if (t < 1) {
        this.animFrame = requestAnimationFrame(tick);
      } else {
        this.animFrame = null;
      }
    };
    this.animFrame = requestAnimationFrame(tick);
  }

  clampViewBox(box) {
    const minW = this.baseBox.w * 0.16;
    const maxW = this.baseBox.w * 1.45;
    const w = Math.max(minW, Math.min(maxW, box.w));
    const ratio = this.baseBox.h / this.baseBox.w;
    const h = w * ratio;

    const minX = this.baseBox.x - this.baseBox.w * 0.35;
    const maxX = this.baseBox.x + this.baseBox.w * 1.35 - w;
    const minY = this.baseBox.y - this.baseBox.h * 0.35;
    const maxY = this.baseBox.y + this.baseBox.h * 1.35 - h;

    return {
      x: Math.max(minX, Math.min(maxX, box.x)),
      y: Math.max(minY, Math.min(maxY, box.y)),
      w,
      h,
    };
  }

  applyViewBox() {
    const { x, y, w, h } = this.viewBox;
    this.svg.setAttribute("viewBox", `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
    const zoomFactor = this.baseBox.w / w;
    this.svg.classList.toggle("is-zoomed-in", zoomFactor >= 1.55);
  }

  focusPoint(pt, zoomFactor = 2.2) {
    if (!pt) return;
    const targetW = this.baseBox.w / zoomFactor;
    const targetH = this.baseBox.h / zoomFactor;
    this.setViewBox(
      {
        x: pt[0] - targetW / 2,
        y: pt[1] - targetH / 2,
        w: targetW,
        h: targetH,
      },
      true
    );
  }

  zoomBy(scale, anchorSvgPt = null) {
    const cx = anchorSvgPt ? anchorSvgPt.x : this.viewBox.x + this.viewBox.w / 2;
    const cy = anchorSvgPt ? anchorSvgPt.y : this.viewBox.y + this.viewBox.h / 2;
    const newW = this.viewBox.w * scale;
    const newH = this.viewBox.h * scale;
    const rx = (cx - this.viewBox.x) / this.viewBox.w;
    const ry = (cy - this.viewBox.y) / this.viewBox.h;
    this.setViewBox(
      {
        x: cx - rx * newW,
        y: cy - ry * newH,
        w: newW,
        h: newH,
      },
      anchorSvgPt === null
    );
  }

  resetZoom() {
    this.setViewBox(this.baseBox, true);
  }

  clientToSvg(clientX, clientY) {
    const rect = this.svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: this.viewBox.x + ((clientX - rect.left) / rect.width) * this.viewBox.w,
      y: this.viewBox.y + ((clientY - rect.top) / rect.height) * this.viewBox.h,
    };
  }

  bindInteractions() {
    // Roda do rato ancorada no cursor
    this.svg.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const factor = ev.deltaY > 0 ? 1.15 : 0.87;
        const pt = this.clientToSvg(ev.clientX, ev.clientY);
        this.zoomBy(factor, pt);
      },
      { passive: false }
    );

    // Pointer Events unificados (rato + toque 1 dedo + pinch 2 dedos)
    this.svg.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      this.svg.setPointerCapture(ev.pointerId);
      this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (this.pointers.size === 1) {
        this.movedDistance = 0;
        this.panStart = {
          clientX: ev.clientX,
          clientY: ev.clientY,
          box: { ...this.viewBox },
        };
        this.pinchStart = null;
      } else if (this.pointers.size === 2) {
        const [p1, p2] = Array.from(this.pointers.values());
        this.pinchStart = {
          dist: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1,
          midClientX: (p1.x + p2.x) / 2,
          midClientY: (p1.y + p2.y) / 2,
          box: { ...this.viewBox },
        };
        this.panStart = null;
      }
    });

    this.svg.addEventListener("pointermove", (ev) => {
      if (!this.pointers.has(ev.pointerId)) return;
      this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const rect = this.svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      if (this.pointers.size === 1 && this.panStart) {
        const dx = ev.clientX - this.panStart.clientX;
        const dy = ev.clientY - this.panStart.clientY;
        this.movedDistance = Math.max(this.movedDistance, Math.hypot(dx, dy));
        const scaleX = this.panStart.box.w / rect.width;
        const scaleY = this.panStart.box.h / rect.height;
        this.viewBox = this.clampViewBox({
          x: this.panStart.box.x - dx * scaleX,
          y: this.panStart.box.y - dy * scaleY,
          w: this.panStart.box.w,
          h: this.panStart.box.h,
        });
        this.applyViewBox();
      } else if (this.pointers.size === 2 && this.pinchStart) {
        const [p1, p2] = Array.from(this.pointers.values());
        const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1;
        const zoomScale = this.pinchStart.dist / dist;
        const newW = this.pinchStart.box.w * zoomScale;
        const newH = this.pinchStart.box.h * zoomScale;
        const rx = (this.pinchStart.midClientX - rect.left) / rect.width;
        const ry = (this.pinchStart.midClientY - rect.top) / rect.height;
        const anchorX = this.pinchStart.box.x + rx * this.pinchStart.box.w;
        const anchorY = this.pinchStart.box.y + ry * this.pinchStart.box.h;

        this.viewBox = this.clampViewBox({
          x: anchorX - rx * newW,
          y: anchorY - ry * newH,
          w: newW,
          h: newH,
        });
        this.applyViewBox();
      }
    });

    const release = (ev) => {
      this.pointers.delete(ev.pointerId);
      if (this.pointers.size < 2) this.pinchStart = null;
      if (this.pointers.size === 0) this.panStart = null;
    };
    this.svg.addEventListener("pointerup", release);
    this.svg.addEventListener("pointercancel", release);
  }
}
