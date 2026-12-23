// js/mapRenderer.js — Motor SVG 2D Arquitetural + Vista Geral do Campus + Pan/Zoom/Pinch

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

const CLEAN_LABELS = {
  AUD_LAGINHA: "Aud. J.J. Laginha",
  E1_BAR_N: "Bar AE",
  E1_BAR_S: "Refeições Sul",
  E1_ESP_EST: "Espaço Estudante",
  E1_PATRIM: "Patrimonial",
  SALA_ACTOS: "Sala de Actos",
  GRANDE_AUD: "Grande Auditório",
  EXP_E2: "Exposições",
  ESPLANADA: "Esplanada",
  B400: "Biblioteca B400",
  LIVRARIA: "Livraria",
  AUD_AB: "Aud. Afonso Barros",
  AUD_SL: "Aud. Silva Leal",
  AA_BAR: "Cafetaria AA",
  ESTUDIO_MM: "Estúdio Multimédia",
  LAB_SINTRA: "Laboratório",
  SINTRA_REC: "Receção BNU",
  SINTRA_COPA: "Copa / Refeições",
  SINTRA_MULTI: "Sala Multiusos",
  PAL_GAB: "Gabinetes",
  PAL_APOIO: "Apoio / Reuniões",
  "1N15": "Sala Estudo (1N15)",
  "1S01": "Serv. Académicos",
  "C2.06": "Bar AE (C2.06)",
  "C3.05": "Cantina (C3.05)",
  "ED4-A-103": "Almedina (A-103)",
};

function formatSvgRoomLabel(room) {
  if (CLEAN_LABELS[room.code]) return CLEAN_LABELS[room.code];
  if (room.code.length <= 9 && !room.code.includes("_")) return room.code;
  const clean = room.name.replace(/^Sala\s+/i, "").replace(/\s*—.*$/, "");
  return clean.length > 16 ? `${clean.slice(0, 15)}…` : clean;
}

export class MapRenderer {
  constructor(svgEl, { onSelectRoom, onSelectPoi, onSelectBuilding } = {}) {
    this.svg = svgEl;
    this.onSelectRoom = onSelectRoom || (() => {});
    this.onSelectPoi = onSelectPoi || (() => {});
    this.onSelectBuilding = onSelectBuilding || (() => {});

    this.mode = "floor"; // "floor" | "overview"
    this.floor = null;
    this.baseBox = { x: 0, y: 0, w: 1000, h: 700 };
    this.viewBox = { x: 0, y: 0, w: 1000, h: 700 };
    this.selectedId = null;
    this.activeFilter = null;
    this.route = null;
    this.animFrame = null;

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

    const shadow = el("filter", { id: "bldgShadow", x: "-10%", y: "-10%", width: "120%", height: "120%" });
    shadow.appendChild(el("feDropShadow", { dx: "0", dy: "8", stdDeviation: "10", "flood-color": "#000000", "flood-opacity": "0.32" }));
    this.defs.appendChild(shadow);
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

  clearAllLayers() {
    this.layerOutline.innerHTML = "";
    this.layerCorridors.innerHTML = "";
    this.layerRooms.innerHTML = "";
    this.layerConnectors.innerHTML = "";
    this.layerPois.innerHTML = "";
    this.layerRoute.innerHTML = "";
  }

  isReducedMotion() {
    return (
      document.documentElement.dataset.motion === "reduced" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  renderCampusOverview(campusData) {
    this.mode = "overview";
    this.floor = null;
    this.clearAllLayers();

    const campusId = campusData.campus.id;
    const statsByBldg = new Map();
    for (const b of campusData.buildings || []) {
      const fCount = b.floorIds.length;
      const rCount = b.floorIds.reduce((acc, fid) => acc + (campusData.floors[fid]?.rooms?.length || 0), 0);
      statsByBldg.set(b.id, `${fCount} pisos · ${rCount} salas`);
    }

    if (campusId === "lisboa") {
      this.baseBox = { x: 0, y: 0, w: 1000, h: 680 };
      // Ruas & Praça Central (alinhado com Guia de Acolhimento + Google Maps)
      this.layerOutline.appendChild(el("polyline", { class: "overview-road", points: "220,95 880,35" }));
      this.layerOutline.appendChild(el("text", { class: "overview-road-label", x: 520, y: 52 }, "Av. Prof. Aníbal de Bettencourt"));

      this.layerOutline.appendChild(el("polyline", { class: "overview-road", points: "80,625 940,595" }));
      this.layerOutline.appendChild(el("text", { class: "overview-road-label", x: 540, y: 632 }, "Av. das Forças Armadas"));

      this.layerOutline.appendChild(el("polygon", { class: "overview-plaza", points: "295,285 605,225 655,395 340,425" }));
      this.layerOutline.appendChild(el("text", { class: "overview-road-label", x: 470, y: 332 }, "Praça Central"));

      // Ligações visuais
      const links = [
        [[278, 225], [345, 195]],
        [[295, 365], [365, 395]],
        [[565, 425], [645, 475]],
      ];
      for (const pts of links) {
        this.layerCorridors.appendChild(el("polyline", { class: "overview-link", points: pointsAttr(pts) }));
      }

      const shapes = [
        { id: "e1", title: "Edifício 1", sub: "Sedas Nunes", poly: [[95, 185], [270, 145], [315, 395], [140, 440]], cx: 205, cy: 292, hole: [[155, 225], [235, 206], [260, 345], [180, 365]] },
        { id: "e2", title: "Edifício 2", sub: "Biblioteca · Cantina · GA", poly: [[335, 130], [740, 88], [765, 195], [535, 225], [510, 265], [400, 278], [395, 210]], cx: 525, cy: 175 },
        { id: "e3", title: "Edifício 3", sub: "Ala Autónoma (AA)", poly: [[360, 385], [600, 315], [630, 445], [395, 495]], cx: 495, cy: 408 },
        { id: "e4", title: "Edifício 4", sub: "Conhecimento e Inovação", poly: [[640, 455], [910, 455], [910, 545], [640, 545]], cx: 775, cy: 498 },
      ];

      // Executive Education (informativo)
      this.layerOutline.appendChild(el("polygon", { class: "building-courtyard", points: "655,235 745,235 765,360 675,360" }));
      this.layerOutline.appendChild(el("text", { class: "overview-bldg-sub", x: 710, y: 300 }, "Executive Ed."));

      for (const s of shapes) {
        const g = el("g", { class: "overview-bldg", tabindex: "0", role: "button", "aria-label": `Abrir ${s.title}` });
        g.appendChild(el("polygon", { class: "overview-bldg-poly", points: pointsAttr(s.poly) }));
        if (s.hole) g.appendChild(el("polygon", { class: "building-courtyard", points: pointsAttr(s.hole) }));
        g.appendChild(el("text", { class: "overview-bldg-title", x: s.cx, y: s.cy - 6 }, s.title));
        g.appendChild(el("text", { class: "overview-bldg-sub", x: s.cx, y: s.cy + 14 }, statsByBldg.get(s.id) || s.sub));
        g.addEventListener("click", () => { if (this.movedDistance <= 6) this.onSelectBuilding(s.id); });
        g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.onSelectBuilding(s.id); } });
        this.layerRooms.appendChild(g);
      }
    } else {
      this.baseBox = { x: 0, y: 0, w: 920, h: 580 };
      this.layerOutline.appendChild(el("polyline", { class: "overview-road", points: "90,480 840,260" }));
      this.layerOutline.appendChild(el("text", { class: "overview-road-label", x: 470, y: 405 }, "Av. Heliodoro Salgado"));
      this.layerCorridors.appendChild(el("polyline", { class: "overview-link", points: "355,310 580,260" }));

      const shapes = [
        { id: "bnu", title: "Edifício 1 — BNU", sub: "Salas · Labs · Multiusos", poly: [[170, 175], [405, 175], [405, 365], [170, 365]], cx: 288, cy: 270 },
        { id: "palacete", title: "Edifício 2 — Palacete", sub: "Gabinetes · Apoio", poly: [[535, 120], [760, 120], [760, 295], [535, 295]], cx: 648, cy: 205 },
      ];
      for (const s of shapes) {
        const g = el("g", { class: "overview-bldg", tabindex: "0", role: "button", "aria-label": `Abrir ${s.title}` });
        g.appendChild(el("polygon", { class: "overview-bldg-poly", points: pointsAttr(s.poly) }));
        g.appendChild(el("text", { class: "overview-bldg-title", x: s.cx, y: s.cy - 6 }, s.title));
        g.appendChild(el("text", { class: "overview-bldg-sub", x: s.cx, y: s.cy + 15 }, statsByBldg.get(s.id) || s.sub));
        g.addEventListener("click", () => { if (this.movedDistance <= 6) this.onSelectBuilding(s.id); });
        this.layerRooms.appendChild(g);
      }
    }

    this.setViewBox(this.baseBox, false);
  }

  renderFloor(floor, { resetView = true } = {}) {
    this.mode = "floor";
    this.floor = floor;
    const pad = 34;
    this.baseBox = {
      x: -pad,
      y: -pad,
      w: floor.viewBox.width + pad * 2,
      h: floor.viewBox.height + pad * 2,
    };

    this.clearAllLayers();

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

    for (const poly of floor.corridorVisuals || []) {
      const pts = pointsAttr(poly);
      this.layerCorridors.appendChild(el("polyline", { class: "corridor-line", points: pts }));
      this.layerCorridors.appendChild(el("polyline", { class: "corridor-axis", points: pts }));
    }

    for (const room of floor.rooms || []) {
      const g = el("g", {
        class: `room-group room-type-${room.type}`,
        "data-room-id": room.id,
        tabindex: "0",
        role: "button",
        "aria-label": `${room.name} (${room.code})`,
      });
      g.appendChild(el("title", {}, `${room.name} (${room.code})`));
      g.appendChild(el("polygon", { class: "room-poly", points: pointsAttr(room.polygon) }));

      const [lx, ly] = room.labelPos || [0, 0];
      g.appendChild(el("text", { class: "room-label", x: lx, y: ly }, formatSvgRoomLabel(room)));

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

    for (const conn of floor.connectors || []) {
      const [x, y] = conn.pos;
      const g = el("g", {
        class: `connector-badge conn-${conn.kind}`,
        transform: `translate(${x}, ${y})`,
      });
      g.appendChild(el("title", {}, conn.label));
      g.appendChild(el("circle", { r: 12, class: "connector-circle" }));
      g.appendChild(el("text", { class: "connector-glyph", y: 3.5 }, POI_GLYPHS[conn.kind] || "•"));
      this.layerConnectors.appendChild(g);
    }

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
      g.appendChild(el("text", { class: "poi-glyph", y: 3.5 }, POI_GLYPHS[poi.category] || "•"));
      g.addEventListener("click", (ev) => {
        if (this.movedDistance > 6) return;
        ev.stopPropagation();
        this.onSelectPoi(poi);
      });
      this.layerPois.appendChild(g);
    }

    if (resetView) this.setViewBox(this.baseBox, false);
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
    if (this.mode !== "floor" || !this.floor) return;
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
    if (this.mode !== "floor" || !this.route || !this.floor) return;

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
        this.layerRoute.appendChild(el("polyline", { class: "route-flow", points: pts }));

        if (!this.isReducedMotion()) {
          const totalLen = line.getTotalLength ? line.getTotalLength() : 600;
          line.style.strokeDasharray = `${totalLen}`;
          line.style.strokeDashoffset = `${totalLen}`;
          requestAnimationFrame(() => {
            line.style.transition = "stroke-dashoffset 600ms cubic-bezier(0.25, 1, 0.5, 1)";
            line.style.strokeDashoffset = "0";
          });
        }
      }

      const startPt = seg.points[0];
      const endPt = seg.points[seg.points.length - 1];
      const segStartNid = seg.nodeIds[0];
      const segEndNid = seg.nodeIds[seg.nodeIds.length - 1];

      this.layerRoute.appendChild(
        el("circle", {
          cx: startPt[0], cy: startPt[1],
          r: segStartNid === firstNodeId ? 9.5 : 7,
          class: segStartNid === firstNodeId ? "route-pin-start" : "route-pin-transfer",
        })
      );
      this.layerRoute.appendChild(
        el("circle", {
          cx: endPt[0], cy: endPt[1],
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
      if (t < 1) this.animFrame = requestAnimationFrame(tick);
      else this.animFrame = null;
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
    this.svg.classList.toggle("is-zoomed-in", zoomFactor >= 1.5);
  }

  focusPoint(pt, zoomFactor = 2.2) {
    if (!pt) return;
    const targetW = this.baseBox.w / zoomFactor;
    const targetH = this.baseBox.h / zoomFactor;
    this.setViewBox({ x: pt[0] - targetW / 2, y: pt[1] - targetH / 2, w: targetW, h: targetH }, true);
  }

  zoomBy(scale, anchorSvgPt = null) {
    const cx = anchorSvgPt ? anchorSvgPt.x : this.viewBox.x + this.viewBox.w / 2;
    const cy = anchorSvgPt ? anchorSvgPt.y : this.viewBox.y + this.viewBox.h / 2;
    const newW = this.viewBox.w * scale;
    const newH = this.viewBox.h * scale;
    const rx = (cx - this.viewBox.x) / this.viewBox.w;
    const ry = (cy - this.viewBox.y) / this.viewBox.h;
    this.setViewBox({ x: cx - rx * newW, y: cy - ry * newH, w: newW, h: newH }, anchorSvgPt === null);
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
    this.svg.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const factor = ev.deltaY > 0 ? 1.15 : 0.87;
      this.zoomBy(factor, this.clientToSvg(ev.clientX, ev.clientY));
    }, { passive: false });

    this.svg.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      this.svg.setPointerCapture(ev.pointerId);
      this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (this.pointers.size === 1) {
        this.movedDistance = 0;
        this.panStart = { clientX: ev.clientX, clientY: ev.clientY, box: { ...this.viewBox } };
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
        const sx = this.panStart.box.w / rect.width;
        const sy = this.panStart.box.h / rect.height;
        this.viewBox = this.clampViewBox({
          x: this.panStart.box.x - dx * sx,
          y: this.panStart.box.y - dy * sy,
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
        this.viewBox = this.clampViewBox({ x: anchorX - rx * newW, y: anchorY - ry * newH, w: newW, h: newH });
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
