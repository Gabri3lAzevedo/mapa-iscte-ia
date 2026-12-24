// js/mapRenderer.js — Motor SVG 2D v0.5: Rótulos Adaptativos, Hover Tip, Transições GPU & Fit de Rota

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

function polyBounds(pts) {
  if (!pts || !pts.length) return { w: 60, h: 40 };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
}

const POI_GLYPHS = {
  wc: "WC", food: "🍽", microwave: "♨", quiet_study: "📖", group_study: "👥",
  power_outlets: "⚡", printer: "🖨", elevator: "↕", stairs: "▤",
  bridge: "⇄", outdoor_link: "↗", entrance: "→", atm: "€", info: "i",
};

const CLEAN_LABELS = {
  AUD_LAGINHA: "Aud. J.J. Laginha", E1_BAR_N: "Bar AE", E1_BAR_S: "Refeições Sul",
  E1_ESP_EST: "Espaço Estudante", E1_PATRIM: "Patrimonial", SALA_ACTOS: "Sala de Actos",
  GRANDE_AUD: "Grande Auditório", EXP_E2: "Exposições", ESPLANADA: "Esplanada",
  B400: "Biblioteca B400", LIVRARIA: "Livraria", AUD_AB: "Aud. Afonso Barros",
  AUD_SL: "Aud. Silva Leal", AA_BAR: "Cafetaria AA", ESTUDIO_MM: "Estúdio Multimédia",
  LAB_SINTRA: "Laboratório", SINTRA_REC: "Receção BNU", SINTRA_COPA: "Copa / Refeições",
  SINTRA_MULTI: "Sala Multiusos", PAL_GAB: "Gabinetes", PAL_APOIO: "Apoio / Reuniões",
  "1N15": "Sala Estudo (1N15)", "1S01": "Serv. Académicos", "C2.06": "Bar AE (C2.06)",
  "C3.05": "Cantina (C3.05)", "ED4-A-103": "Almedina (A-103)",
};

function formatSvgRoomLabel(room) {
  if (CLEAN_LABELS[room.code]) return CLEAN_LABELS[room.code];
  if (room.code.length <= 9 && !room.code.includes("_")) return room.code;
  const clean = room.name.replace(/^Sala\s+/i, "").replace(/\s*—.*$/, "");
  return clean.length > 16 ? `${clean.slice(0, 15)}…` : clean;
}

export function floorHasFilterMatch(floor, filterCat) {
  if (!floor || !filterCat) return 0;
  let count = 0;
  for (const r of floor.rooms || []) {
    if (
      r.tags?.includes(filterCat) ||
      (filterCat === "food" && r.type === "food") ||
      (filterCat === "quiet_study" && (r.type === "library" || r.type === "study"))
    ) count++;
  }
  for (const p of floor.pois || []) {
    if (p.category === filterCat) count++;
  }
  if (filterCat === "elevator") {
    for (const c of floor.connectors || []) {
      if (c.kind === "elevator") count++;
    }
  }
  return count;
}

export class MapRenderer {
  constructor(svgEl, { onSelectRoom, onSelectPoi, onSelectBuilding, onBlankClick, onZoomChange, onHoverInfo } = {}) {
    this.svg = svgEl;
    this.onSelectRoom = onSelectRoom || (() => {});
    this.onSelectPoi = onSelectPoi || (() => {});
    this.onSelectBuilding = onSelectBuilding || (() => {});
    this.onBlankClick = onBlankClick || (() => {});
    this.onZoomChange = onZoomChange || (() => {});
    this.onHoverInfo = onHoverInfo || (() => {});

    this.mode = "overview";
    this.floor = null;
    this.campusData = null;
    this.overviewCenters = new Map();
    this.contentBox = { x: 0, y: 0, w: 1000, h: 700 };
    this.cam = { cx: 500, cy: 350, zoom: 1.0 };
    this.fitUnitsPerPx = 1.0;

    this.selectedId = null;
    this.activeFilter = null;
    this.route = null;
    this.animFrame = null;
    this.transitionTimer = null;

    this.pointers = new Map();
    this.panState = null;
    this.pinchState = null;
    this.movedDistance = 0;
    this.hasCaptured = false;

    this.initLayers();
    this.bindInteractions();

    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(() => {
        if (Math.abs(this.cam.zoom - 1.0) < 0.02 && !this.animFrame) {
          this.cam = this.computeFitCamera();
        }
        this.syncViewBox();
      });
      this.ro.observe(this.svg);
    }
  }

  initLayers() {
    this.svg.innerHTML = "";
    this.svg.setAttribute("preserveAspectRatio", "none");
    this.defs = el("defs");

    const shadow = el("filter", { id: "bldgShadow", x: "-10%", y: "-10%", width: "120%", height: "120%" });
    shadow.appendChild(el("feDropShadow", { dx: "0", dy: "8", stdDeviation: "10", "flood-color": "#000000", "flood-opacity": "0.34" }));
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

  cancelTransition() {
    if (this.transitionTimer) {
      clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
    this.svg.classList.remove(
      "is-transitioning-out", "is-transitioning-out-back",
      "is-entering", "is-entering-back",
      "is-floor-enter-up", "is-floor-enter-down"
    );
  }

  isReducedMotion() {
    return (
      document.documentElement.dataset.motion === "reduced" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  getViewportSize() {
    const rect = this.svg.getBoundingClientRect();
    return {
      width: Math.max(1, rect.width || window.innerWidth || 1000),
      height: Math.max(1, rect.height || window.innerHeight || 700),
      left: rect.left,
      top: rect.top,
    };
  }

  computeFitCamera() {
    const vp = this.getViewportSize();
    const padTop = 64;
    const padOther = 28;
    const availW = Math.max(120, vp.width - padOther * 2);
    const availH = Math.max(120, vp.height - padTop - padOther);

    this.fitUnitsPerPx = Math.max(this.contentBox.w / availW, this.contentBox.h / availH);
    const topBiasSvg = ((padTop - padOther) / 2) * this.fitUnitsPerPx;
    return {
      cx: this.contentBox.x + this.contentBox.w / 2,
      cy: this.contentBox.y + this.contentBox.h / 2 - topBiasSvg,
      zoom: 1.0,
    };
  }

  clampCamera(cam) {
    const zoom = Math.max(0.55, Math.min(6.5, cam.zoom));
    const marginX = this.contentBox.w * 0.55;
    const marginY = this.contentBox.h * 0.55;
    return {
      cx: Math.max(this.contentBox.x - marginX, Math.min(this.contentBox.x + this.contentBox.w + marginX, cam.cx)),
      cy: Math.max(this.contentBox.y - marginY, Math.min(this.contentBox.y + this.contentBox.h + marginY, cam.cy)),
      zoom,
    };
  }

  getCurrentViewBox() {
    const vp = this.getViewportSize();
    const unitsPerPx = this.fitUnitsPerPx / this.cam.zoom;
    const w = vp.width * unitsPerPx;
    const h = vp.height * unitsPerPx;
    return { x: this.cam.cx - w / 2, y: this.cam.cy - h / 2, w, h, unitsPerPx };
  }

  syncViewBox() {
    if (!this.contentBox.w || !this.contentBox.h) return;
    const vp = this.getViewportSize();
    const availW = Math.max(120, vp.width - 56);
    const availH = Math.max(120, vp.height - 92);
    this.fitUnitsPerPx = Math.max(this.contentBox.w / availW, this.contentBox.h / availH);
    this.cam = this.clampCamera(this.cam);

    const vb = this.getCurrentViewBox();
    this.svg.setAttribute("viewBox", `${vb.x.toFixed(2)} ${vb.y.toFixed(2)} ${vb.w.toFixed(2)} ${vb.h.toFixed(2)}`);
    this.svg.classList.toggle("is-zoomed-in", this.cam.zoom >= 1.5);
    this.onZoomChange(Math.round(this.cam.zoom * 100));
  }

  animateCameraTo(targetCam, animate = true, duration = 240) {
    if (this.animFrame) {
      cancelAnimationFrame(this.animFrame);
      this.animFrame = null;
    }
    const goal = this.clampCamera(targetCam);
    if (!animate || this.isReducedMotion()) {
      this.cam = goal;
      this.syncViewBox();
      return;
    }
    const start = { ...this.cam };
    const t0 = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      this.cam = {
        cx: start.cx + (goal.cx - start.cx) * e,
        cy: start.cy + (goal.cy - start.cy) * e,
        zoom: start.zoom + (goal.zoom - start.zoom) * e,
      };
      this.syncViewBox();
      if (t < 1) this.animFrame = requestAnimationFrame(step);
      else this.animFrame = null;
    };
    this.animFrame = requestAnimationFrame(step);
  }

  /**
   * Enquadra suavemente um conjunto de pontos (ex.: segmento da rota no piso atual).
   */
  fitPoints(points, animate = true) {
    if (!points || points.length < 2) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const bw = Math.max(140, maxX - minX + 180);
    const bh = Math.max(140, maxY - minY + 180);
    const vp = this.getViewportSize();
    const availW = Math.max(160, vp.width - 140);
    const availH = Math.max(160, vp.height - 160);
    const neededUpp = Math.max(bw / availW, bh / availH);
    const zoom = Math.max(1.0, Math.min(2.6, this.fitUnitsPerPx / neededUpp));
    this.animateCameraTo({ cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, zoom }, animate, 280);
  }

  transitionToBuilding(buildingId, onRenderFloor) {
    this.cancelTransition();
    this.onHoverInfo(null);
    if (this.isReducedMotion() || this.mode !== "overview") {
      onRenderFloor();
      return;
    }

    const center = this.overviewCenters.get(buildingId);
    if (center) {
      this.animateCameraTo({ cx: center[0], cy: center[1], zoom: 2.55 }, true, 220);
    }
    this.svg.classList.add("is-transitioning-out");

    this.transitionTimer = setTimeout(() => {
      this.transitionTimer = null;
      this.svg.classList.remove("is-transitioning-out");
      this.svg.classList.add("is-entering");
      onRenderFloor();
      void this.svg.getBoundingClientRect();
      requestAnimationFrame(() => {
        this.svg.classList.remove("is-entering");
      });
    }, 210);
  }

  transitionToOverview(onRenderOverview) {
    this.cancelTransition();
    this.onHoverInfo(null);
    if (this.isReducedMotion() || this.mode === "overview") {
      onRenderOverview();
      return;
    }

    this.svg.classList.add("is-transitioning-out-back");
    this.transitionTimer = setTimeout(() => {
      this.transitionTimer = null;
      this.svg.classList.remove("is-transitioning-out-back");
      this.svg.classList.add("is-entering-back");
      onRenderOverview();
      void this.svg.getBoundingClientRect();
      requestAnimationFrame(() => {
        this.svg.classList.remove("is-entering-back");
      });
    }, 170);
  }

  animateFloorSwitch(direction, onRenderFloor) {
    this.cancelTransition();
    this.onHoverInfo(null);
    if (this.isReducedMotion() || !direction) {
      onRenderFloor();
      return;
    }
    const cls = direction > 0 ? "is-floor-enter-up" : "is-floor-enter-down";
    this.svg.classList.add(cls);
    onRenderFloor();
    void this.svg.getBoundingClientRect();
    requestAnimationFrame(() => {
      this.svg.classList.remove(cls);
    });
  }

  clientToSvg(clientX, clientY) {
    const vp = this.getViewportSize();
    const vb = this.getCurrentViewBox();
    return {
      x: vb.x + (clientX - vp.left) * vb.unitsPerPx,
      y: vb.y + (clientY - vp.top) * vb.unitsPerPx,
    };
  }

  zoomAtClient(factor, clientX = null, clientY = null, animate = false) {
    this.cancelTransition();
    if (this.animFrame) {
      cancelAnimationFrame(this.animFrame);
      this.animFrame = null;
    }
    const nextZoom = Math.max(0.55, Math.min(6.5, this.cam.zoom * factor));
    if (clientX === null || clientY === null) {
      this.animateCameraTo({ ...this.cam, zoom: nextZoom }, animate);
      return;
    }
    const vp = this.getViewportSize();
    const before = this.clientToSvg(clientX, clientY);
    const nextUnitsPerPx = this.fitUnitsPerPx / nextZoom;
    const dxPx = clientX - (vp.left + vp.width / 2);
    const dyPx = clientY - (vp.top + vp.height / 2);
    this.cam = this.clampCamera({
      cx: before.x - dxPx * nextUnitsPerPx,
      cy: before.y - dyPx * nextUnitsPerPx,
      zoom: nextZoom,
    });
    this.syncViewBox();
  }

  zoomBy(scaleFactor) {
    this.zoomAtClient(1 / scaleFactor, null, null, true);
  }

  resetZoom(animate = true) {
    this.animateCameraTo(this.computeFitCamera(), animate);
  }

  focusPoint(pt, zoomLevel = 2.2) {
    if (!pt) return;
    this.animateCameraTo({ cx: pt[0], cy: pt[1], zoom: zoomLevel }, true);
  }

  renderCampusOverview(campusData) {
    this.mode = "overview";
    this.floor = null;
    this.campusData = campusData;
    this.overviewCenters.clear();
    this.clearAllLayers();

    const campusId = campusData.campus.id;
    const statsByBldg = new Map();
    const filterCountByBldg = new Map();
    const routeBuildings = new Set((this.route?.segments || []).map((s) => s.buildingId));

    for (const b of campusData.buildings || []) {
      const fCount = b.floorIds.length;
      const rCount = b.floorIds.reduce((acc, fid) => acc + (campusData.floors[fid]?.rooms?.length || 0), 0);
      statsByBldg.set(b.id, `${fCount} pisos · ${rCount} salas`);
      if (this.activeFilter) {
        const fc = b.floorIds.reduce((acc, fid) => acc + floorHasFilterMatch(campusData.floors[fid], this.activeFilter), 0);
        filterCountByBldg.set(b.id, fc);
      }
    }

    let shapes = [];
    if (campusId === "lisboa") {
      this.contentBox = { x: 40, y: 20, w: 920, h: 635 };
      this.layerOutline.appendChild(el("polyline", { class: "overview-road", points: "220,95 880,35" }));
      this.layerOutline.appendChild(el("text", { class: "overview-road-label", x: 520, y: 52 }, "Av. Prof. Aníbal de Bettencourt"));
      this.layerOutline.appendChild(el("polyline", { class: "overview-road", points: "80,625 940,595" }));
      this.layerOutline.appendChild(el("text", { class: "overview-road-label", x: 540, y: 632 }, "Av. das Forças Armadas · Metro Entrecampos / Cidade Univ."));
      this.layerOutline.appendChild(el("polygon", { class: "overview-plaza", points: "295,285 605,225 655,395 340,425" }));
      this.layerOutline.appendChild(el("text", { class: "overview-road-label", x: 470, y: 332 }, "Praça Central"));

      // Rosa dos ventos discreta
      const comp = el("g", { class: "overview-compass", transform: "translate(918, 128)" });
      comp.appendChild(el("circle", { r: 18, fill: "none", "stroke-width": 1.3 }));
      comp.appendChild(el("polygon", { points: "0,-13 4,-2 0,-5 -4,-2", fill: "currentColor", stroke: "none" }));
      comp.appendChild(el("text", { y: 11, "font-size": 9, "font-weight": 800, "text-anchor": "middle", stroke: "none" }, "N"));
      this.layerOutline.appendChild(comp);

      // Passadiço coberto (azul) vs percursos exteriores (verde tracejado)
      this.layerCorridors.appendChild(el("polyline", { class: "overview-bridge", points: "278,225 345,195" }));
      for (const pts of [[[295, 365], [365, 395]], [[565, 425], [645, 475]]]) {
        this.layerCorridors.appendChild(el("polyline", { class: "overview-link", points: pointsAttr(pts) }));
      }

      this.layerOutline.appendChild(el("polygon", { class: "building-courtyard", points: "655,235 745,235 765,360 675,360" }));
      this.layerOutline.appendChild(el("text", { class: "overview-bldg-sub", x: 710, y: 300 }, "Executive Ed."));

      shapes = [
        { id: "e1", title: "Edifício 1", sub: "Sedas Nunes", poly: [[95, 185], [270, 145], [315, 395], [140, 440]], cx: 205, cy: 292, badgePos: [262, 165], hole: [[155, 225], [235, 206], [260, 345], [180, 365]] },
        { id: "e2", title: "Edifício 2", sub: "Biblioteca · Cantina · GA", poly: [[335, 130], [740, 88], [765, 195], [535, 225], [510, 265], [400, 278], [395, 210]], cx: 525, cy: 175, badgePos: [728, 108] },
        { id: "e3", title: "Edifício 3", sub: "Ala Autónoma (AA)", poly: [[360, 385], [600, 315], [630, 445], [395, 495]], cx: 495, cy: 408, badgePos: [592, 336] },
        { id: "e4", title: "Edifício 4", sub: "Conhecimento e Inovação", poly: [[640, 455], [910, 455], [910, 545], [640, 545]], cx: 775, cy: 498, badgePos: [890, 472] },
      ];
    } else {
      this.contentBox = { x: 80, y: 90, w: 770, h: 420 };
      this.layerOutline.appendChild(el("polyline", { class: "overview-road", points: "90,480 840,260" }));
      this.layerOutline.appendChild(el("text", { class: "overview-road-label", x: 470, y: 405 }, "Av. Heliodoro Salgado · Estação Portela / Sintra"));
      this.layerCorridors.appendChild(el("polyline", { class: "overview-link", points: "355,310 580,260" }));

      shapes = [
        { id: "bnu", title: "Edifício 1 — BNU", sub: "Salas · Labs · Multiusos", poly: [[170, 175], [405, 175], [405, 365], [170, 365]], cx: 288, cy: 270, badgePos: [385, 194] },
        { id: "palacete", title: "Edifício 2 — Palacete", sub: "Gabinetes · Apoio", poly: [[535, 120], [760, 120], [760, 295], [535, 295]], cx: 648, cy: 205, badgePos: [740, 140] },
      ];
    }

    const totalFilterHits = this.activeFilter
      ? Array.from(filterCountByBldg.values()).reduce((a, b) => a + b, 0)
      : 0;

    for (const s of shapes) {
      this.overviewCenters.set(s.id, [s.cx, s.cy]);
      const matchCount = filterCountByBldg.get(s.id) || 0;
      const inRoute = routeBuildings.has(s.id);
      const cls = [
        "overview-bldg",
        inRoute ? "has-route" : "",
        this.activeFilter && totalFilterHits > 0 ? (matchCount > 0 ? "is-filter-match" : "is-dimmed") : "",
      ].filter(Boolean).join(" ");

      const g = el("g", { class: cls, tabindex: "0", role: "button", "aria-label": `Explorar ${s.title}` });
      g.appendChild(el("polygon", { class: "overview-bldg-poly", points: pointsAttr(s.poly) }));
      if (s.hole) g.appendChild(el("polygon", { class: "building-courtyard", points: pointsAttr(s.hole) }));
      g.appendChild(el("text", { class: "overview-bldg-title", x: s.cx, y: s.cy - 6 }, s.title));
      g.appendChild(el("text", { class: "overview-bldg-sub", x: s.cx, y: s.cy + 14 }, statsByBldg.get(s.id) || s.sub));

      if (this.activeFilter && matchCount > 0) {
        const [bx, by] = s.badgePos;
        g.appendChild(el("circle", { cx: bx, cy: by, r: 13, class: "overview-badge-bg" }));
        g.appendChild(el("text", { x: bx, y: by, class: "overview-badge-txt" }, String(matchCount)));
      }

      g.addEventListener("pointerenter", (ev) => {
        if (ev.pointerType === "mouse") {
          this.onHoverInfo({ title: s.title, sub: `${s.sub} · Clica para abrir pisos`, x: ev.clientX, y: ev.clientY });
        }
      });
      g.addEventListener("pointermove", (ev) => {
        if (ev.pointerType === "mouse") {
          this.onHoverInfo({ title: s.title, sub: `${s.sub} · Clica para abrir pisos`, x: ev.clientX, y: ev.clientY });
        }
      });
      g.addEventListener("pointerleave", () => this.onHoverInfo(null));

      g.addEventListener("click", (ev) => {
        if (this.movedDistance <= 6) {
          ev.stopPropagation();
          this.onHoverInfo(null);
          this.onSelectBuilding(s.id);
        }
      });
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.onSelectBuilding(s.id); }
      });
      this.layerRooms.appendChild(g);
    }

    if (this.route?.segments?.length > 1) {
      const bldgSeq = [];
      for (const seg of this.route.segments) {
        if (bldgSeq[bldgSeq.length - 1] !== seg.buildingId) bldgSeq.push(seg.buildingId);
      }
      if (bldgSeq.length >= 2) {
        const pts = bldgSeq.map((bid) => this.overviewCenters.get(bid)).filter(Boolean);
        if (pts.length >= 2) {
          const pStr = pointsAttr(pts);
          this.layerRoute.appendChild(el("polyline", { class: "route-glow", points: pStr }));
          this.layerRoute.appendChild(el("polyline", { class: "overview-route-link", points: pStr }));
          this.layerRoute.appendChild(el("polyline", { class: "route-flow", points: pStr }));
        }
      }
    }

    this.resetZoom(false);
  }

  renderFloor(floor, { resetView = true } = {}) {
    this.mode = "floor";
    this.floor = floor;
    this.contentBox = { x: 0, y: 0, w: floor.viewBox.width, h: floor.viewBox.height };
    this.clearAllLayers();

    if (floor.outline?.length) {
      this.layerOutline.appendChild(el("polygon", { class: "building-outline", points: pointsAttr(floor.outline) }));
    }
    for (const cy of floor.courtyards || []) {
      this.layerOutline.appendChild(el("polygon", { class: "building-courtyard", points: pointsAttr(cy) }));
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
      g.appendChild(el("polygon", { class: "room-poly", points: pointsAttr(room.polygon) }));

      const [lx, ly] = room.labelPos || [0, 0];
      const textStr = formatSvgRoomLabel(room);
      const { w, h } = polyBounds(room.polygon);
      // Tipografia adaptativa + rotação automática em salas estreitas/altas (ex.: 1N1..1N14, ala D)
      const rotate = h > w * 1.45 && w < 38 && textStr.length >= 3;
      const majorDim = rotate ? h : w;
      const minorDim = rotate ? w : h;
      const estSize = Math.min(majorDim / Math.max(textStr.length * 0.66, 2.2), minorDim * 0.42);
      const fontSize = Math.max(6.2, Math.min(11.2, estSize)).toFixed(1);

      const labelAttrs = { class: "room-label", x: lx, y: ly, "font-size": fontSize };
      if (rotate) labelAttrs.transform = `rotate(-90 ${lx} ${ly})`;
      g.appendChild(el("text", labelAttrs, textStr));

      g.addEventListener("pointerenter", (ev) => {
        if (ev.pointerType === "mouse" && !this.hasCaptured) {
          this.onHoverInfo({ title: room.name, sub: `${room.code} · Clica para detalhes/rota`, x: ev.clientX, y: ev.clientY });
        }
      });
      g.addEventListener("pointermove", (ev) => {
        if (ev.pointerType === "mouse" && !this.hasCaptured) {
          this.onHoverInfo({ title: room.name, sub: `${room.code} · Clica para detalhes/rota`, x: ev.clientX, y: ev.clientY });
        }
      });
      g.addEventListener("pointerleave", () => this.onHoverInfo(null));

      g.addEventListener("click", (ev) => {
        if (this.movedDistance > 6) return;
        ev.stopPropagation();
        this.onHoverInfo(null);
        this.onSelectRoom(room);
      });
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this.onSelectRoom(room); }
      });

      this.layerRooms.appendChild(g);
    }

    for (const conn of floor.connectors || []) {
      const [x, y] = conn.pos;
      const g = el("g", { class: `connector-badge conn-${conn.kind}`, transform: `translate(${x}, ${y})` });
      g.appendChild(el("circle", { r: 12, class: "connector-circle" }));
      g.appendChild(el("text", { class: "connector-glyph", y: 3.5 }, POI_GLYPHS[conn.kind] || "•"));
      g.addEventListener("pointerenter", (ev) => {
        if (ev.pointerType === "mouse" && !this.hasCaptured) {
          this.onHoverInfo({ title: conn.label, sub: conn.accessible ? "Acessível" : "Apenas escadas", x: ev.clientX, y: ev.clientY });
        }
      });
      g.addEventListener("pointerleave", () => this.onHoverInfo(null));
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
      g.appendChild(el("circle", { r: 11, class: "poi-circle" }));
      g.appendChild(el("text", { class: "poi-glyph", y: 3.5 }, POI_GLYPHS[poi.category] || "•"));
      g.addEventListener("pointerenter", (ev) => {
        if (ev.pointerType === "mouse" && !this.hasCaptured) {
          this.onHoverInfo({ title: poi.name, sub: poi.notes || "Ponto de interesse", x: ev.clientX, y: ev.clientY });
        }
      });
      g.addEventListener("pointerleave", () => this.onHoverInfo(null));
      g.addEventListener("click", (ev) => {
        if (this.movedDistance > 6) return;
        ev.stopPropagation();
        this.onHoverInfo(null);
        this.onSelectPoi(poi);
      });
      this.layerPois.appendChild(g);
    }

    if (resetView) this.resetZoom(false);
    else this.syncViewBox();
    this.applyHighlights();
    this.renderRouteOverlay();
  }

  setSelected(id) {
    this.selectedId = id;
    this.applyHighlights();
  }

  setFilter(category) {
    this.activeFilter = category;
    if (this.mode === "overview" && this.campusData) {
      this.renderCampusOverview(this.campusData);
      return;
    }
    this.applyHighlights();
  }

  applyHighlights() {
    if (this.mode !== "floor" || !this.floor) return;
    const f = this.activeFilter;
    // BUG FIX v0.5: Não atenuar a planta toda se este piso não tiver qualquer resultado para o filtro!
    const hasAnyMatchHere = f ? floorHasFilterMatch(this.floor, f) > 0 : false;

    for (const g of this.layerRooms.querySelectorAll(".room-group")) {
      const rid = g.getAttribute("data-room-id");
      const room = this.floor.rooms.find((r) => r.id === rid);
      const isSelected = rid === this.selectedId;
      g.classList.toggle("is-selected", isSelected);

      if (f && hasAnyMatchHere) {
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
      if (f && hasAnyMatchHere) {
        const match = poi?.category === f;
        g.classList.toggle("is-filter-match", Boolean(match));
        g.classList.toggle("is-dimmed", !match && !isSelected);
      } else {
        g.classList.remove("is-filter-match", "is-dimmed");
      }
    }

    for (const g of this.layerConnectors.querySelectorAll(".connector-badge")) {
      if (f === "elevator" && hasAnyMatchHere) {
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
    if (this.mode === "overview" && this.campusData) {
      this.renderCampusOverview(this.campusData);
    } else {
      this.renderRouteOverlay();
    }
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
            line.style.transition = "stroke-dashoffset 580ms cubic-bezier(0.25, 1, 0.5, 1)";
            line.style.strokeDashoffset = "0";
          });
        }
      }

      const startPt = seg.points[0];
      const endPt = seg.points[seg.points.length - 1];
      const segStartNid = seg.nodeIds[0];
      const segEndNid = seg.nodeIds[seg.nodeIds.length - 1];

      if (segEndNid === lastNodeId) {
        this.layerRoute.appendChild(el("circle", { cx: endPt[0], cy: endPt[1], r: 10, class: "route-pin-pulse" }));
      }
      this.layerRoute.appendChild(el("circle", {
        cx: startPt[0], cy: startPt[1],
        r: segStartNid === firstNodeId ? 9.5 : 7,
        class: segStartNid === firstNodeId ? "route-pin-start" : "route-pin-transfer",
      }));
      this.layerRoute.appendChild(el("circle", {
        cx: endPt[0], cy: endPt[1],
        r: segEndNid === lastNodeId ? 10 : 7,
        class: segEndNid === lastNodeId ? "route-pin-end" : "route-pin-transfer",
      }));
    }
  }

  bindInteractions() {
    this.svg.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      this.onHoverInfo(null);
      let dy = ev.deltaY;
      if (ev.deltaMode === 1) dy *= 32;
      else if (ev.deltaMode === 2) dy *= 240;
      const clamped = Math.max(-220, Math.min(220, dy));
      const factor = Math.exp(-clamped * 0.002);
      this.zoomAtClient(factor, ev.clientX, ev.clientY, false);
    }, { passive: false });

    this.svg.addEventListener("dblclick", (ev) => {
      if (ev.target.closest(".room-group, .poi-marker, .overview-bldg")) return;
      this.resetZoom(true);
    });

    this.svg.addEventListener("click", (ev) => {
      if (this.movedDistance > 6) return;
      if (!ev.target.closest(".room-group, .poi-marker, .overview-bldg")) {
        this.onBlankClick();
      }
    });

    this.svg.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      if (this.animFrame) {
        cancelAnimationFrame(this.animFrame);
        this.animFrame = null;
      }
      this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (this.pointers.size === 1) {
        this.movedDistance = 0;
        this.hasCaptured = false;
        this.panState = {
          pointerId: ev.pointerId,
          startX: ev.clientX,
          startY: ev.clientY,
          startCam: { ...this.cam },
          unitsPerPx: this.fitUnitsPerPx / this.cam.zoom,
        };
        this.pinchState = null;
      } else if (this.pointers.size === 2) {
        const [p1, p2] = Array.from(this.pointers.values());
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        this.pinchState = {
          startDist: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1,
          startZoom: this.cam.zoom,
          anchorSvg: this.clientToSvg(midX, midY),
        };
        this.panState = null;
      }
    });

    this.svg.addEventListener("pointermove", (ev) => {
      if (!this.pointers.has(ev.pointerId)) return;
      this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (this.pointers.size === 1 && this.panState) {
        const dx = ev.clientX - this.panState.startX;
        const dy = ev.clientY - this.panState.startY;
        this.movedDistance = Math.max(this.movedDistance, Math.hypot(dx, dy));

        if (this.movedDistance > 4 && !this.hasCaptured) {
          this.hasCaptured = true;
          this.onHoverInfo(null);
          this.svg.classList.add("is-panning");
          try { this.svg.setPointerCapture(ev.pointerId); } catch {}
        }

        if (this.hasCaptured) {
          this.cam = this.clampCamera({
            cx: this.panState.startCam.cx - dx * this.panState.unitsPerPx,
            cy: this.panState.startCam.cy - dy * this.panState.unitsPerPx,
            zoom: this.panState.startCam.zoom,
          });
          this.syncViewBox();
        }
      } else if (this.pointers.size === 2 && this.pinchState) {
        const [p1, p2] = Array.from(this.pointers.values());
        const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1;
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const nextZoom = Math.max(0.55, Math.min(6.5, this.pinchState.startZoom * (dist / this.pinchState.startDist)));
        const vp = this.getViewportSize();
        const nextUnitsPerPx = this.fitUnitsPerPx / nextZoom;
        const dxPx = midX - (vp.left + vp.width / 2);
        const dyPx = midY - (vp.top + vp.height / 2);

        this.movedDistance = 99;
        this.cam = this.clampCamera({
          cx: this.pinchState.anchorSvg.x - dxPx * nextUnitsPerPx,
          cy: this.pinchState.anchorSvg.y - dyPx * nextUnitsPerPx,
          zoom: nextZoom,
        });
        this.syncViewBox();
      }
    });

    const endPointer = (ev) => {
      if (this.hasCaptured) {
        try { this.svg.releasePointerCapture(ev.pointerId); } catch {}
      }
      this.pointers.delete(ev.pointerId);

      if (this.pointers.size === 1) {
        const [remId, remPt] = Array.from(this.pointers.entries())[0];
        this.pinchState = null;
        this.panState = {
          pointerId: remId,
          startX: remPt.x,
          startY: remPt.y,
          startCam: { ...this.cam },
          unitsPerPx: this.fitUnitsPerPx / this.cam.zoom,
        };
      } else if (this.pointers.size === 0) {
        this.pinchState = null;
        this.panState = null;
        this.hasCaptured = false;
        this.svg.classList.remove("is-panning");
        requestAnimationFrame(() => { this.movedDistance = 0; });
      }
    };

    this.svg.addEventListener("pointerup", endPointer);
    this.svg.addEventListener("pointercancel", endPointer);
  }
}
