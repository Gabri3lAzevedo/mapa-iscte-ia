// js/mapRenderer.js — Motor SVG 2D v0.8: Arquitetura Real, LOD 3 Níveis, Ícones Monocromáticos & Overview Data-Driven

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

function arcPath(cx, cy, r, startDeg, endDeg) {
  const s = (startDeg * Math.PI) / 180;
  const e = (endDeg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(s);
  const y1 = cy + r * Math.sin(s);
  const x2 = cx + r * Math.cos(e);
  const y2 = cy + r * Math.sin(e);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

// Biblioteca vetorial monocromática (zero emojis — consistente em todos os SO e temas)
const ICON_DEFS = {
  wc: `<text x="12" y="15.5" font-size="10.5" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">WC</text>`,
  food: `<path d="M7 4v7a2 2 0 0 0 4 0V4M9 4v16M16 4c-1.8 0-3 1.9-3 4.5s1.2 4.5 3 4.5v7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`,
  microwave: `<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="6" y="9" width="9" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="18" cy="10" r="1" fill="currentColor"/><circle cx="18" cy="14" r="1" fill="currentColor"/>`,
  quiet_study: `<path d="M4 6.5C4 5.7 4.7 5 5.5 5H11v13H5.5A1.5 1.5 0 0 0 4 19.5V6.5ZM20 6.5c0-.8-.7-1.5-1.5-1.5H13v13h5.5a1.5 1.5 0 0 1 1.5 1.5V6.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
  group_study: `<circle cx="9" cy="8.5" r="2.7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 18c0-2.5 2-4.2 4.5-4.2s4.5 1.7 4.5 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="16.5" cy="9.5" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M15.8 14.3c2 .3 3.7 1.7 3.7 3.7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`,
  power_outlets: `<path d="M13 3L5.5 13h5.5l-1 8 7.5-10h-5.5l1-8Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>`,
  printer: `<path d="M7 9V4h10v5M6 17H4v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5h-2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><rect x="7" y="14" width="10" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/>`,
  elevator: `<rect x="4" y="4" width="16" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 10.5L12 7.5l2.5 3M9.5 13.5L12 16.5l2.5-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  stairs: `<path d="M4 18h4v-4h4v-4h4V6h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ramp: `<path d="M4 18h16L4 10v8Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>`,
  bridge: `<path d="M3 15h18M6 15v-4a6 6 0 0 1 12 0v4M12 15v-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  outdoor_link: `<path d="M6 18L18 6M10 6h8v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  entrance: `<path d="M4 12h13m-4-4 4 4-4 4M19 5v14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  atm: `<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 10h18M7 14h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  info: `<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5M12 7.5v.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  metro: `<rect x="6" y="4" width="12" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 11h12M9 20l2-3M15 20l-2-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  train: `<rect x="5" y="4" width="14" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 10h14M8.5 19.5l1.5-3.5M15.5 19.5 14 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  bus: `<rect x="4" y="5" width="16" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 12h16M8 17v2M16 17v2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  gira: `<circle cx="7" cy="15.5" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="17" cy="15.5" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7 15.5l4-6.5h4l2 6.5M11 9l2 6.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`,
  parking: `<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><text x="12" y="16" font-size="11.5" font-weight="800" text-anchor="middle" fill="currentColor" stroke="none">P</text>`,
  emergency: `<path d="M12 4l9 15H3L12 4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4M12 16.5v.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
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
  AA406: "Refeições AA406",
  ESTUDIO_MM: "Estúdio Multimédia",
  LAB_SINTRA: "Laboratório",
  SINTRA_REC: "Receção BNU",
  SINTRA_SEC: "Secretariado",
  SINTRA_COPA: "Copa / Refeições",
  SINTRA_MULTI: "Sala Multiusos",
  PAL_COPA: "Copa Palacete",
  PAL_REC: "Receção",
  PAL_UATA: "UATA",
  PAL_GAB: "Gabinetes",
  PAL_SALAS: "Salas de Aula",
  PAL_AE: "AE e Núcleos",
  PAL_TERRACO: "Terraço",
  "1N15": "Sala Estudo (1N15)",
  "1N9": "1N09",
  "1S01": "Serv. Académicos",
  "C2.06": "Bar AE (C2.06)",
  "C3.05": "Cantina (C3.05)",
  "ED4-A-103": "Almedina",
  "ED4-A008": "CVTT (A008)",
};

const MAJOR_ROOM_TYPES = new Set(["auditorium", "library", "food", "service", "study"]);

function formatSvgRoomLabel(room) {
  if (room.labelShort) return room.labelShort;
  if (CLEAN_LABELS[room.code]) return CLEAN_LABELS[room.code];
  if (room.code.length <= 9 && !room.code.includes("_")) return room.code;
  const clean = room.name.replace(/^Sala\s+/i, "").replace(/\s*—.*$/, "");
  return clean.length > 16 ? `${clean.slice(0, 15)}…` : clean;
}

function niceScaleLength(rawMeters) {
  const steps = [1, 2, 5, 10, 15, 20, 25, 30, 50, 75, 100, 150, 200];
  let best = steps[0];
  for (const s of steps) {
    if (s <= rawMeters) best = s;
  }
  return best;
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
  constructor(svgEl, { onSelectRoom, onSelectPoi, onSelectBuilding, onBlankClick, onZoomChange, onHoverInfo, onScaleChange, onJumpRouteSegment } = {}) {
    this.svg = svgEl;
    this.onSelectRoom = onSelectRoom || (() => {});
    this.onSelectPoi = onSelectPoi || (() => {});
    this.onSelectBuilding = onSelectBuilding || (() => {});
    this.onBlankClick = onBlankClick || (() => {});
    this.onZoomChange = onZoomChange || (() => {});
    this.onHoverInfo = onHoverInfo || (() => {});
    this.onScaleChange = onScaleChange || (() => {});
    this.onJumpRouteSegment = onJumpRouteSegment || (() => {});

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

    for (const [id, markup] of Object.entries(ICON_DEFS)) {
      const sym = el("symbol", { id: `ico-${id}`, viewBox: "0 0 24 24" });
      sym.innerHTML = markup;
      this.defs.appendChild(sym);
    }

    // Patterns SVG leves para separar espaço construído de pátios, zonas verdes e terraços
    const patCourt = el("pattern", { id: "patCourtyard", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
    patCourt.appendChild(el("line", { x1: 0, y1: 0, x2: 0, y2: 8, class: "pat-hatch-line" }));
    this.defs.appendChild(patCourt);

    const patGreen = el("pattern", { id: "patGreen", width: 10, height: 10, patternUnits: "userSpaceOnUse" });
    patGreen.appendChild(el("circle", { cx: 2.5, cy: 2.5, r: 0.9, class: "pat-dot-green" }));
    patGreen.appendChild(el("circle", { cx: 7.5, cy: 7.5, r: 0.9, class: "pat-dot-green" }));
    this.defs.appendChild(patGreen);

    const patTerrace = el("pattern", { id: "patTerrace", width: 10, height: 10, patternUnits: "userSpaceOnUse" });
    patTerrace.appendChild(el("path", { d: "M 10 0 L 0 0 0 10", fill: "none", class: "pat-grid-line" }));
    this.defs.appendChild(patTerrace);

    this.svg.appendChild(this.defs);

    this.layerContext = el("g", { class: "layer-context" });
    this.layerOutline = el("g", { class: "layer-outline" });
    this.layerZones = el("g", { class: "layer-zones" });
    this.layerCorridors = el("g", { class: "layer-corridors" });
    this.layerRooms = el("g", { class: "layer-rooms" });
    this.layerArch = el("g", { class: "layer-arch" });
    this.layerConnectors = el("g", { class: "layer-connectors" });
    this.layerPois = el("g", { class: "layer-pois" });
    this.layerLabels = el("g", { class: "layer-labels" });
    this.layerRoute = el("g", { class: "layer-route" });

    this.svg.append(
      this.layerContext,
      this.layerOutline,
      this.layerZones,
      this.layerCorridors,
      this.layerRooms,
      this.layerArch,
      this.layerConnectors,
      this.layerPois,
      this.layerLabels,
      this.layerRoute
    );
  }

  clearAllLayers() {
    for (const g of [
      this.layerContext, this.layerOutline, this.layerZones, this.layerCorridors,
      this.layerRooms, this.layerArch, this.layerConnectors, this.layerPois,
      this.layerLabels, this.layerRoute,
    ]) {
      g.innerHTML = "";
    }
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

    // 3 níveis reais de Level of Detail (LOD) via classes CSS
    const z = this.cam.zoom;
    this.svg.classList.toggle("lod-low", z < 0.95);
    this.svg.classList.toggle("lod-mid", z >= 0.95 && z < 1.55);
    this.svg.classList.toggle("lod-high", z >= 1.55);
    this.svg.classList.toggle("is-zoomed-in", z >= 1.5);

    this.onZoomChange(Math.round(z * 100));

    // Escala métrica dinâmica e ângulo Norte
    if (this.mode === "floor" && this.floor?.metersPerUnit) {
      const metersPerPx = vb.unitsPerPx * this.floor.metersPerUnit;
      const targetPx = 88;
      const labelM = niceScaleLength(targetPx * metersPerPx);
      const barPx = Math.max(36, Math.min(126, labelM / metersPerPx));
      this.onScaleChange({
        visible: true,
        barPx: Math.round(barPx),
        label: `${labelM} m`,
        northAngle: this.floor.northAngle || 0,
      });
    } else if (this.mode === "overview" && this.campusData?.overview?.compass) {
      this.onScaleChange({
        visible: false,
        barPx: 0,
        label: "",
        northAngle: this.campusData.overview.compass.northDeg || 0,
      });
    } else {
      this.onScaleChange({ visible: false, barPx: 0, label: "", northAngle: 0 });
    }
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
    // Reserva margem extra à esquerda no desktop para não tapar a rota com o cartão do planeador
    const leftPad = vp.width >= 900 && this.route ? 300 : 70;
    const availW = Math.max(160, vp.width - leftPad - 90);
    const availH = Math.max(160, vp.height - 160);
    const neededUpp = Math.max(bw / availW, bh / availH);
    const zoom = Math.max(1.0, Math.min(2.6, this.fitUnitsPerPx / neededUpp));
    const unitsPerPx = this.fitUnitsPerPx / zoom;
    const leftBiasSvg = ((leftPad - 90) / 2) * unitsPerPx;
    this.animateCameraTo({ cx: (minX + maxX) / 2 - leftBiasSvg, cy: (minY + maxY) / 2, zoom }, animate, 280);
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
      this.animateCameraTo({ cx: center[0], cy: center[1], zoom: 2.4 }, true, 210);
    }
    this.svg.classList.add("is-transitioning-out");
    this.transitionTimer = setTimeout(() => {
      this.transitionTimer = null;
      this.svg.classList.remove("is-transitioning-out");
      this.svg.classList.add("is-entering");
      onRenderFloor();
      void this.svg.getBoundingClientRect();
      requestAnimationFrame(() => this.svg.classList.remove("is-entering"));
    }, 190);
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
      requestAnimationFrame(() => this.svg.classList.remove("is-entering-back"));
    }, 160);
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
    requestAnimationFrame(() => this.svg.classList.remove(cls));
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

  attachHover(node, title, sub) {
    const emit = (ev) => {
      if (ev.pointerType === "mouse" && !this.hasCaptured) {
        this.onHoverInfo({ title, sub, x: ev.clientX, y: ev.clientY });
      }
    };
    node.addEventListener("pointerenter", emit);
    node.addEventListener("pointermove", emit);
    node.addEventListener("pointerleave", () => this.onHoverInfo(null));
  }

  renderOverviewCompass(compass) {
    if (!compass) return;
    const g = el("g", { class: "overview-compass", transform: `translate(${compass.x}, ${compass.y})` });
    g.appendChild(el("circle", { r: 20, fill: "none", "stroke-width": 1.3 }));
    const arrow = el("g", { transform: `rotate(${compass.northDeg || 0})` });
    arrow.appendChild(el("polygon", { points: "0,-15 4,-2 0,-5 -4,-2", fill: "currentColor", stroke: "none" }));
    arrow.appendChild(el("polygon", { points: "0,12 3.2,2 0,4.5 -3.2,2", fill: "currentColor", opacity: "0.35", stroke: "none" }));
    g.appendChild(arrow);
    g.appendChild(el("text", { y: -24, "font-size": 9.5, "font-weight": 800, "text-anchor": "middle", stroke: "none" }, "N"));
    this.layerLabels.appendChild(g);
  }

  renderCampusOverview(campusData) {
    this.mode = "overview";
    this.floor = null;
    this.campusData = campusData;
    this.overviewCenters.clear();
    this.clearAllLayers();

    const ov = campusData.overview;
    if (!ov) return;

    this.contentBox = {
      x: ov.viewBox.x || 0,
      y: ov.viewBox.y || 0,
      w: ov.viewBox.width,
      h: ov.viewBox.height,
    };

    const statsByBldg = new Map();
    const filterCountByBldg = new Map();
    const routeBuildings = new Set((this.route?.segments || []).map((s) => s.buildingId));

    for (const b of campusData.buildings || []) {
      const fCount = b.floorIds.length;
      const rCount = b.floorIds.reduce((acc, fid) => acc + (campusData.floors[fid]?.rooms?.length || 0), 0);
      statsByBldg.set(b.id, `${fCount} ${fCount === 1 ? "piso" : "pisos"} · ${rCount} salas`);
      if (this.activeFilter) {
        const fc = b.floorIds.reduce((acc, fid) => acc + floorHasFilterMatch(campusData.floors[fid], this.activeFilter), 0);
        filterCountByBldg.set(b.id, fc);
      }
    }

    // Zonas verdes (fundo suave + padrão de micro-pontos)
    for (const ga of ov.greenAreas || []) {
      const pts = pointsAttr(ga.points);
      this.layerContext.appendChild(el("polygon", { class: "overview-green-bg", points: pts }));
      this.layerContext.appendChild(el("polygon", { class: "overview-green", points: pts }));
    }

    // Praças e pátios
    for (const pl of ov.plazas || []) {
      this.layerContext.appendChild(el("polygon", { class: `overview-plaza is-${pl.kind || "plaza"}`, points: pointsAttr(pl.points) }));
      if (pl.label && pl.labelPos) {
        this.layerLabels.appendChild(el("text", { class: "overview-plaza-label", x: pl.labelPos[0], y: pl.labelPos[1] }, pl.label));
      }
    }

    // Estradas envolventes
    for (const rd of ov.roads || []) {
      const pts = pointsAttr(rd.points);
      this.layerContext.appendChild(el("polyline", {
        class: `overview-road-casing is-${rd.kind || "major"}`,
        points: pts,
        "stroke-width": (rd.width || 24) + 3,
      }));
      this.layerContext.appendChild(el("polyline", {
        class: `overview-road is-${rd.kind || "major"}`,
        points: pts,
        "stroke-width": rd.width || 24,
      }));
      if (rd.kind === "major") {
        this.layerContext.appendChild(el("polyline", { class: "overview-road-centerline", points: pts }));
      }
      if (rd.label && rd.labelPos) {
        const attrs = { class: "overview-road-label", x: rd.labelPos[0], y: rd.labelPos[1] };
        if (rd.labelAngle) attrs.transform = `rotate(${rd.labelAngle} ${rd.labelPos[0]} ${rd.labelPos[1]})`;
        this.layerLabels.appendChild(el("text", attrs, rd.label));
      }
    }

    // Edifícios envolventes de contexto (Executive Ed., quarteirões vizinhos)
    for (const cb of ov.contextBuildings || []) {
      this.layerOutline.appendChild(el("polygon", {
        class: `overview-context-bldg${cb.dashed ? " is-dashed" : ""}`,
        points: pointsAttr(cb.points),
      }));
      if (cb.label && cb.labelPos) {
        this.layerLabels.appendChild(el("text", { class: "overview-context-label", x: cb.labelPos[0], y: cb.labelPos[1] }, cb.label));
      }
    }

    // Ligações exteriores e passadiços
    for (const lk of ov.links || []) {
      this.layerCorridors.appendChild(el("polyline", {
        class: lk.kind === "bridge" ? "overview-bridge" : "overview-link",
        points: pointsAttr(lk.points),
      }));
    }

    const totalFilterHits = this.activeFilter
      ? Array.from(filterCountByBldg.values()).reduce((a, b) => a + b, 0)
      : 0;

    // Edifícios interativos e landmarks
    for (const s of ov.buildings || []) {
      if (s.isLandmark) {
        this.layerOutline.appendChild(el("polygon", { class: "overview-landmark-poly", points: pointsAttr(s.poly) }));
        this.layerLabels.appendChild(el("text", { class: "overview-context-label", x: s.center[0], y: s.center[1] }, s.title));
        continue;
      }

      const anchor = s.routeAnchor || s.center;
      this.overviewCenters.set(s.id, anchor);
      const matchCount = filterCountByBldg.get(s.id) || 0;
      const inRoute = routeBuildings.has(s.id);
      const cls = [
        "overview-bldg",
        inRoute ? "has-route" : "",
        this.activeFilter && totalFilterHits > 0 ? (matchCount > 0 ? "is-filter-match" : "is-dimmed") : "",
      ].filter(Boolean).join(" ");

      const g = el("g", { class: cls, tabindex: "0", role: "button", "aria-label": `Explorar ${s.title}` });
      // Sombra arquitetural flat (100% GPU, sem filter: url())
      g.appendChild(el("polygon", { class: "overview-bldg-shadow", points: pointsAttr(s.poly), transform: "translate(4, 6)" }));
      g.appendChild(el("polygon", { class: "overview-bldg-poly", points: pointsAttr(s.poly) }));
      for (const h of s.holes || []) {
        g.appendChild(el("polygon", { class: "building-courtyard", points: pointsAttr(h) }));
      }
      g.appendChild(el("text", { class: "overview-bldg-title", x: s.center[0], y: s.center[1] - 4 }, s.title));
      const subX = s.subPos ? s.subPos[0] : s.center[0];
      const subY = s.subPos ? s.subPos[1] : s.center[1] + 15;
      g.appendChild(el("text", { class: "overview-bldg-sub", x: subX, y: subY }, statsByBldg.get(s.id) || s.sub));

      if (this.activeFilter && matchCount > 0) {
        const [bx, by] = s.badgePos || [s.center[0] + 40, s.center[1] - 28];
        g.appendChild(el("circle", { cx: bx, cy: by, r: 13, class: "overview-badge-bg" }));
        g.appendChild(el("text", { x: bx, y: by, class: "overview-badge-txt" }, String(matchCount)));
      }

      this.attachHover(g, s.title, `${s.sub} · Clica para abrir pisos`);
      g.addEventListener("click", (ev) => {
        if (this.movedDistance <= 6) {
          ev.stopPropagation();
          this.onHoverInfo(null);
          this.onSelectBuilding(s.id);
        }
      });
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.onSelectBuilding(s.id);
        }
      });
      this.layerRooms.appendChild(g);
    }

    // Marcadores de entrada
    for (const ent of ov.entrances || []) {
      const g = el("g", { class: "arch-entrance", transform: `translate(${ent.pos[0]}, ${ent.pos[1]}) rotate(${ent.angle || 0})` });
      g.appendChild(el("path", { d: "M -7 0 L 5 0 M 1 -4.5 L 6 0 L 1 4.5", class: "entrance-arrow" }));
      this.attachHover(g, ent.label || "Entrada", "Acesso ao edifício");
      this.layerArch.appendChild(g);
    }

    // Pontos de Encontro (Emergência)
    for (const ap of ov.assemblyPoints || []) {
      const g = el("g", { class: "overview-assembly", transform: `translate(${ap.pos[0]}, ${ap.pos[1]})` });
      g.appendChild(el("rect", { x: -10, y: -10, width: 20, height: 20, rx: 4, class: "assembly-bg" }));
      g.appendChild(el("path", { d: "M-5 -5l2.5 2.5m0 0-2.5 2.5M5 -5L2.5 -2.5m0 0L5 0M-5 5l2.5-2.5M5 5L2.5 2.5", fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round" }));
      this.attachHover(g, ap.label, "Ponto de Encontro (Evacuação)");
      this.layerPois.appendChild(g);
    }

    // Pinos de Transportes / Estacionamento
    for (const tp of ov.transitPins || []) {
      const g = el("g", { class: `overview-transit is-${tp.kind}`, transform: `translate(${tp.pos[0]}, ${tp.pos[1]})` });
      g.appendChild(el("circle", { r: 10.5, class: "transit-pin-bg" }));
      g.appendChild(el("use", { href: `#ico-${ICON_DEFS[tp.kind] ? tp.kind : "info"}`, x: -6.5, y: -6.5, width: 13, height: 13, class: "svg-ico" }));
      g.appendChild(el("text", { class: "transit-pin-label", x: 0, y: 21 }, tp.label));
      this.attachHover(g, tp.label, "Transporte / Acesso ao campus");
      this.layerPois.appendChild(g);
    }

    this.renderOverviewCompass(ov.compass);

    // Rota inter-edifício na Vista Geral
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

    // Contorno duplo arquitetural (sombra flat GPU + parede exterior espessa)
    if (floor.outline?.length) {
      const pts = pointsAttr(floor.outline);
      this.layerOutline.appendChild(el("polygon", { class: "building-outline-shadow", points: pts, transform: "translate(5, 7)" }));
      this.layerOutline.appendChild(el("polygon", { class: "building-outline", points: pts }));
    }
    for (const cy of floor.courtyards || []) {
      const cpts = pointsAttr(cy);
      this.layerOutline.appendChild(el("polygon", { class: "building-courtyard-bg", points: cpts }));
      this.layerOutline.appendChild(el("polygon", { class: "building-courtyard", points: cpts }));
    }

    // Zonas arquiteturais (esplanadas, terraços, coberturas)
    for (const z of floor.features?.zones || []) {
      this.layerZones.appendChild(el("polygon", { class: `arch-zone is-${z.kind || "void"}`, points: pointsAttr(z.points) }));
      if (z.label && z.labelPos) {
        this.layerLabels.appendChild(el("text", { class: "arch-zone-label", x: z.labelPos[0], y: z.labelPos[1] }, z.label));
      }
    }

    // Corredores com casing duplo (fundo casing + faixa central transitável + eixo sutil)
    for (const poly of floor.corridorVisuals || []) {
      this.layerCorridors.appendChild(el("polyline", { class: "corridor-casing", points: pointsAttr(poly) }));
    }
    for (const poly of floor.corridorVisuals || []) {
      this.layerCorridors.appendChild(el("polyline", { class: "corridor-line", points: pointsAttr(poly) }));
    }
    for (const poly of floor.corridorVisuals || []) {
      this.layerCorridors.appendChild(el("polyline", { class: "corridor-axis", points: pointsAttr(poly) }));
    }

    // Salas vetoriais
    for (const room of floor.rooms || []) {
      const isMajor = MAJOR_ROOM_TYPES.has(room.type);
      const g = el("g", {
        class: `room-group room-type-${room.type}${isMajor ? " is-major" : ""}`,
        "data-room-id": room.id,
        tabindex: "0",
        role: "button",
        "aria-label": `${room.name} (${room.code})`,
      });
      g.appendChild(el("polygon", { class: "room-poly", points: pointsAttr(room.polygon) }));

      const [lx, ly] = room.labelPos || [0, 0];
      const textStr = formatSvgRoomLabel(room);
      const { w, h } = polyBounds(room.polygon);
      const explicitRot = typeof room.labelRotate === "number" ? room.labelRotate : null;
      const autoRot = explicitRot === null && h > w * 1.45 && w < 38 && textStr.length >= 3;
      const angle = explicitRot !== null ? explicitRot : (autoRot ? -90 : 0);

      const majorDim = Math.abs(Math.abs(angle) - 90) < 25 ? h : w;
      const minorDim = Math.abs(Math.abs(angle) - 90) < 25 ? w : h;
      const estSize = Math.min(majorDim / Math.max(textStr.length * 0.64, 2.1), minorDim * 0.42);
      const fontSize = Math.max(6.1, Math.min(11.4, estSize));

      const labelAttrs = {
        class: `room-label${isMajor ? " is-major-lbl" : " is-detail-lbl"}`,
        x: lx,
        y: ly,
        "font-size": fontSize.toFixed(1),
        "stroke-width": `${Math.max(1.2, fontSize * 0.28).toFixed(2)}px`,
      };
      if (angle) labelAttrs.transform = `rotate(${angle} ${lx} ${ly})`;
      g.appendChild(el("text", labelAttrs, textStr));

      const subParts = [room.code];
      if (room.capacity) subParts.push(`${room.capacity} lug.`);
      if (room.areaM2) subParts.push(`${room.areaM2.toFixed(1).replace(".", ",")} m²`);
      if (room.verified === false) subParts.push("a validar");
      this.attachHover(g, room.name, `${subParts.join(" · ")} · Clica para detalhes`);

      g.addEventListener("click", (ev) => {
        if (this.movedDistance > 6) return;
        ev.stopPropagation();
        this.onHoverInfo(null);
        this.onSelectRoom(room);
      });
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          this.onSelectRoom(room);
        }
      });

      this.layerRooms.appendChild(g);

      // Ticks de porta (LOD médio/alto)
      for (const dp of room.doorCoords || []) {
        this.layerArch.appendChild(el("circle", { cx: dp[0], cy: dp[1], r: 2.3, class: "door-tick" }));
      }
    }

    // Bancadas em arco de auditório
    for (const sa of floor.features?.seating || []) {
      const rows = sa.rows || 4;
      for (let i = 0; i < rows; i++) {
        const r = sa.r1 + ((sa.r2 - sa.r1) * i) / Math.max(1, rows - 1);
        this.layerArch.appendChild(el("path", {
          d: arcPath(sa.cx, sa.cy, r, sa.startDeg, sa.endDeg),
          class: "seating-arc",
        }));
      }
    }

    // Degraus vetoriais de escadas
    for (const st of floor.features?.stairs || []) {
      const sg = el("g", { class: "arch-stairs", transform: `translate(${st.x}, ${st.y}) rotate(${st.angle || 0})` });
      sg.appendChild(el("rect", { x: 0, y: 0, width: st.w, height: st.h, rx: 2, class: "stairs-box" }));
      const steps = 6;
      for (let i = 1; i < steps; i++) {
        const yy = (st.h * i) / steps;
        sg.appendChild(el("line", { x1: 2, y1: yy, x2: st.w - 2, y2: yy, class: "stairs-step" }));
      }
      this.layerArch.appendChild(sg);
    }

    // Setas de entrada / ligação
    for (const ent of floor.features?.entrances || []) {
      const eg = el("g", { class: "arch-entrance", transform: `translate(${ent.pos[0]}, ${ent.pos[1]}) rotate(${ent.angle || 0})` });
      eg.appendChild(el("path", { d: "M -7 0 L 5 0 M 1 -4.5 L 6 0 L 1 4.5", class: "entrance-arrow" }));
      this.attachHover(eg, ent.label || "Entrada", "Acesso / Ligação");
      this.layerArch.appendChild(eg);
    }

    // Rótulos de ala / macro-orientação (visíveis logo a zoom baixo)
    for (const lbl of floor.features?.labels || []) {
      const attrs = {
        class: `floor-macro-label is-${lbl.kind || "wing"}`,
        x: lbl.pos[0],
        y: lbl.pos[1],
        "font-size": lbl.size || 12,
      };
      if (lbl.angle) attrs.transform = `rotate(${lbl.angle} ${lbl.pos[0]} ${lbl.pos[1]})`;
      this.layerLabels.appendChild(el("text", attrs, lbl.text));
    }

    // Conectores (elevadores, escadas, passadiços, acessos exteriores) com ícones SVG monocromáticos
    for (const conn of floor.connectors || []) {
      const [x, y] = conn.pos;
      const iconId = ICON_DEFS[conn.kind] ? conn.kind : "info";
      const g = el("g", { class: `connector-badge conn-${conn.kind}`, transform: `translate(${x}, ${y})` });
      g.appendChild(el("circle", { r: 11.5, class: "connector-circle" }));
      g.appendChild(el("use", { href: `#ico-${iconId}`, x: -7, y: -7, width: 14, height: 14, class: "svg-ico" }));
      this.attachHover(g, conn.label, conn.notes || (conn.accessible ? "Acessível (sem escadas)" : "Apenas escadas"));
      this.layerConnectors.appendChild(g);
    }

    // POIs com ícones SVG monocromáticos + suporte total a teclado
    for (const poi of floor.pois || []) {
      const [x, y] = poi.pos;
      const iconId = ICON_DEFS[poi.category] ? poi.category : "info";
      const g = el("g", {
        class: `poi-marker poi-cat-${poi.category}`,
        "data-poi-id": poi.id,
        transform: `translate(${x}, ${y})`,
        tabindex: "0",
        role: "button",
        "aria-label": poi.name,
      });
      g.appendChild(el("circle", { r: 10.5, class: "poi-circle" }));
      g.appendChild(el("use", { href: `#ico-${iconId}`, x: -6.5, y: -6.5, width: 13, height: 13, class: "svg-ico" }));
      const meta = poi.verified ? (poi.notes || "Ponto de interesse verificado") : `${poi.notes ? `${poi.notes} · ` : ""}Localização a validar`;
      this.attachHover(g, poi.name, meta);
      g.addEventListener("click", (ev) => {
        if (this.movedDistance > 6) return;
        ev.stopPropagation();
        this.onHoverInfo(null);
        this.onSelectPoi(poi);
      });
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          this.onSelectPoi(poi);
        }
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

    const segs = this.route.segments || [];
    const matchingEntries = [];
    for (let i = 0; i < segs.length; i++) {
      if (segs[i].floorId === this.floor.id) matchingEntries.push({ seg: segs[i], idx: i });
    }
    if (matchingEntries.length === 0) return;

    const firstNodeId = this.route.path[0];
    const lastNodeId = this.route.path[this.route.path.length - 1];

    for (const { seg, idx } of matchingEntries) {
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
            line.style.transition = "stroke-dashoffset 520ms cubic-bezier(0.25, 1, 0.5, 1)";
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

      // Pílula vetorial clicável no ponto de transferência -> salta para o próximo troço com movimento real
      if (segEndNid !== lastNodeId && idx < segs.length - 1) {
        let nextIdx = idx + 1;
        while (
          nextIdx < segs.length - 1 &&
          segs[nextIdx].buildingId === seg.buildingId &&
          segs[nextIdx].points.length < 2
        ) {
          nextIdx++;
        }
        const targetSeg = segs[nextIdx];
        if (targetSeg && targetSeg.floorId !== this.floor.id) {
          const sameBldg = targetSeg.buildingId === seg.buildingId;
          const arrow = sameBldg
            ? (targetSeg.level > seg.level ? "↑" : "↓")
            : "→";
          const shortBldg = String(targetSeg.buildingName || "")
            .replace(/^Edifício\s+/i, "Ed. ")
            .replace(/\s*\([^)]*\)/g, "")
            .trim();
          const pillText = sameBldg ? `${arrow} ${targetSeg.floorCode}` : `${arrow} ${shortBldg}`;
          const pillW = Math.max(58, pillText.length * 6.4 + 18);
          const pillH = 22;

          // Posicionar acima/abaixo do pino dentro do viewBox sem sair do ecrã
          const vbW = this.contentBox.w || 1000;
          const vbH = this.contentBox.h || 700;
          let px = endPt[0];
          let py = endPt[1] - 24;
          if (py - pillH / 2 < 10) py = endPt[1] + 24;
          if (px - pillW / 2 < 10) px = pillW / 2 + 10;
          if (px + pillW / 2 > vbW - 10) px = vbW - pillW / 2 - 10;
          if (py + pillH / 2 > vbH - 10) py = vbH - pillH / 2 - 10;

          const pg = el("g", {
            class: "route-xfer-pill",
            transform: `translate(${px.toFixed(1)}, ${py.toFixed(1)})`,
            tabindex: "0",
            role: "button",
            "aria-label": `Saltar para ${targetSeg.buildingName}, ${targetSeg.floorCode}`,
          });
          pg.appendChild(el("rect", {
            x: (-pillW / 2).toFixed(1),
            y: (-pillH / 2).toFixed(1),
            width: pillW.toFixed(1),
            height: pillH,
            rx: pillH / 2,
            class: "xfer-pill-bg",
          }));
          pg.appendChild(el("text", { class: "xfer-pill-txt", x: 0, y: 0.5 }, pillText));
          this.attachHover(pg, `Continuar em ${targetSeg.buildingName}`, `${targetSeg.floorCode} · Clica para saltar`);

          const go = (ev) => {
            if (ev) ev.stopPropagation();
            if (this.movedDistance > 6) return;
            this.onHoverInfo(null);
            this.onJumpRouteSegment(targetSeg.buildingId, targetSeg.floorId);
          };
          pg.addEventListener("click", go);
          pg.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter" || ev.key === " ") {
              ev.preventDefault();
              go(ev);
            }
          });
          this.layerRoute.appendChild(pg);
        }
      }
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
