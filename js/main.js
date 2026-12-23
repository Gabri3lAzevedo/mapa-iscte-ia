// js/main.js — Controlador principal da PWA Mapa ISCTE IA

import { findIndoorPath } from "./astar.js";
import { MapRenderer } from "./mapRenderer.js";
import { buildSearchIndex, findEntityByExternalCode, searchEntities } from "./search.js";
import { CampusStore, loadPrefs, parseNextClassFromIcs, savePrefs } from "./store.js";
import {
  renderBuildingTabs,
  renderCampusSwitch,
  renderDetailCard,
  renderFloorTabs,
  renderRoutePanel,
  renderSearchResults,
} from "./ui.js";

const store = new CampusStore();
let prefs = loadPrefs();

const state = {
  manifest: null,
  campusData: null,
  searchIndex: [],
  buildingId: null,
  floorId: null,
  selectedEntity: null,
  originEntity: null,
  destEntity: null,
  route: null,
  activeFilter: null,
};

const dom = {
  campusSwitch: document.getElementById("campusSwitch"),
  buildingTabs: document.getElementById("buildingTabs"),
  floorTabs: document.getElementById("floorTabs"),
  schematicBadge: document.getElementById("schematicBadge"),
  searchInput: document.getElementById("searchInput"),
  searchClear: document.getElementById("searchClear"),
  searchResults: document.getElementById("searchResults"),
  filterChips: document.getElementById("filterChips"),
  detailCard: document.getElementById("detailCard"),
  routePanel: document.getElementById("routePanel"),
  mapSvg: document.getElementById("mapSvg"),
  btnZoomIn: document.getElementById("btnZoomIn"),
  btnZoomOut: document.getElementById("btnZoomOut"),
  btnZoomReset: document.getElementById("btnZoomReset"),
  btnAccessible: document.getElementById("btnAccessible"),
  btnTheme: document.getElementById("btnTheme"),
  btnMotion: document.getElementById("btnMotion"),
  btnIcs: document.getElementById("btnIcs"),
  icsFileInput: document.getElementById("icsFileInput"),
  toast: document.getElementById("toast"),
  statsFooter: document.getElementById("statsFooter"),
};

const renderer = new MapRenderer(dom.mapSvg, {
  onSelectRoom: (room) => {
    const ent = state.searchIndex.find((e) => e.entityType === "room" && e.id === room.id);
    if (ent) selectEntity(ent, false);
  },
  onSelectPoi: (poi) => {
    const ent = state.searchIndex.find((e) => e.entityType === "poi" && e.id === poi.id);
    if (ent) selectEntity(ent, false);
  },
});

function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.classList.add("is-visible");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => dom.toast.classList.remove("is-visible"), 2600);
}

function applyPrefsToDom() {
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.dataset.motion = prefs.motion;
  dom.btnTheme.textContent = prefs.theme === "amoled" ? "☾" : "☀";
  dom.btnTheme.title = prefs.theme === "amoled" ? "Mudar para modo claro" : "Mudar para modo AMOLED";
  dom.btnMotion.classList.toggle("is-active", prefs.motion === "reduced");
  dom.btnMotion.title = prefs.motion === "reduced" ? "Animações reduzidas ativas" : "Reduzir animações";
  dom.btnAccessible.classList.toggle("is-active", prefs.accessibleOnly);
  dom.btnAccessible.setAttribute("aria-pressed", String(prefs.accessibleOnly));
}

async function switchCampus(campusId, { resetRoute = true } = {}) {
  const campusData = await store.loadCampus(campusId);
  state.campusData = campusData;
  state.searchIndex = buildSearchIndex(campusData);
  state.buildingId = campusData.campus.defaultBuildingId;
  state.floorId = campusData.campus.defaultFloorId;
  state.selectedEntity = null;
  if (resetRoute) {
    state.originEntity = null;
    state.destEntity = null;
    state.route = null;
    renderer.setRoute(null);
  }
  prefs = savePrefs({ lastCampusId: campusData.campus.id });

  renderCampusSwitch(dom.campusSwitch, state.manifest.campuses, campusData.campus.id, (id) => {
    switchCampus(id).catch((err) => showToast(err.message));
  });

  renderBuildingAndFloors();
  renderCurrentFloor(true);
  updateCards();
  updateStats();
}

function renderBuildingAndFloors() {
  const { buildings, floors } = state.campusData;
  const activeBuilding = buildings.find((b) => b.id === state.buildingId) || buildings[0];
  state.buildingId = activeBuilding.id;
  if (!activeBuilding.floorIds.includes(state.floorId)) {
    state.floorId = activeBuilding.floorIds[0];
  }

  const routeFloorIds = new Set((state.route?.segments || []).map((s) => s.floorId));

  renderBuildingTabs(dom.buildingTabs, buildings, state.buildingId, (bid) => {
    state.buildingId = bid;
    const b = buildings.find((x) => x.id === bid);
    // Se a rota passa por este edifício, abre logo nesse piso
    const matchingSeg = (state.route?.segments || []).find((s) => s.buildingId === bid);
    state.floorId = matchingSeg ? matchingSeg.floorId : b.floorIds[0];
    renderBuildingAndFloors();
    renderCurrentFloor(true);
  });

  renderFloorTabs(dom.floorTabs, floors, activeBuilding.floorIds, state.floorId, routeFloorIds, (fid) => {
    state.floorId = fid;
    renderBuildingAndFloors();
    renderCurrentFloor(true);
    updateCards();
  });
}

function renderCurrentFloor(resetView = true) {
  const floor = state.campusData.floors[state.floorId];
  if (!floor) return;
  dom.schematicBadge.hidden = !floor.schematic;
  renderer.renderFloor(floor, { resetView });
}

function selectEntity(entity, shouldFocus = true) {
  state.selectedEntity = entity;
  if (entity.buildingId !== state.buildingId || entity.floorId !== state.floorId) {
    state.buildingId = entity.buildingId;
    state.floorId = entity.floorId;
    renderBuildingAndFloors();
    renderCurrentFloor(true);
  }
  renderer.setSelected(entity.id);
  if (shouldFocus && entity.center) {
    renderer.focusPoint(entity.center, 2.3);
  }
  updateCards();
}

function recomputeRoute() {
  if (!state.originEntity || !state.destEntity) {
    state.route = null;
    renderer.setRoute(null);
    renderBuildingAndFloors();
    updateCards();
    return;
  }
  state.route = findIndoorPath(
    state.campusData,
    state.originEntity.nodeIds,
    state.destEntity.nodeIds,
    { accessibleOnly: prefs.accessibleOnly }
  );
  renderer.setRoute(state.route);
  renderBuildingAndFloors();
  updateCards();

  if (state.route && state.originEntity.floorId !== state.floorId) {
    state.buildingId = state.originEntity.buildingId;
    state.floorId = state.originEntity.floorId;
    renderBuildingAndFloors();
    renderCurrentFloor(true);
  }
}

function updateCards() {
  renderDetailCard(dom.detailCard, state.selectedEntity, {
    onSetOrigin: (ent) => {
      state.originEntity = ent;
      recomputeRoute();
      showToast(`Origem: ${ent.name}`);
    },
    onSetDest: (ent) => {
      state.destEntity = ent;
      if (!state.originEntity) {
        // Origem padrão: receção ou entrada do campus se ainda não houver origem escolhida
        const fallback =
          state.searchIndex.find((e) => e.type === "info" && e.buildingId === ent.buildingId) ||
          state.searchIndex.find((e) => e.type === "info") ||
          state.searchIndex[0];
        if (fallback && fallback.id !== ent.id) {
          state.originEntity = fallback;
          showToast(`Origem automática: ${fallback.name}`);
        }
      }
      recomputeRoute();
    },
    onCopyLink: (ent, btn) => {
      const url = new URL(window.location.href);
      url.searchParams.set("campus", state.campusData.campus.id);
      url.searchParams.set("to", ent.code);
      if (state.originEntity) url.searchParams.set("from", state.originEntity.code);
      navigator.clipboard?.writeText(url.toString()).then(
        () => {
          btn.textContent = "Copiado";
          setTimeout(() => (btn.textContent = "Link"), 1400);
        },
        () => showToast(url.toString())
      );
    },
    onClose: () => {
      state.selectedEntity = null;
      renderer.setSelected(null);
      updateCards();
    },
  });

  renderRoutePanel(dom.routePanel, {
    origin: state.originEntity,
    dest: state.destEntity,
    route: state.route,
    accessibleOnly: prefs.accessibleOnly,
    activeFloorId: state.floorId,
    onJumpFloor: (bid, fid) => {
      state.buildingId = bid;
      state.floorId = fid;
      renderBuildingAndFloors();
      renderCurrentFloor(true);
      updateCards();
    },
    onSwap: () => {
      [state.originEntity, state.destEntity] = [state.destEntity, state.originEntity];
      recomputeRoute();
    },
    onClear: () => {
      state.originEntity = null;
      state.destEntity = null;
      state.route = null;
      renderer.setRoute(null);
      renderBuildingAndFloors();
      updateCards();
    },
  });
}

function updateStats() {
  const m = state.manifest.campuses.find((c) => c.id === state.campusData.campus.id);
  if (!m) return;
  dom.statsFooter.textContent = `${m.name} · ${m.buildingsCount} edifícios · ${m.floorsCount} pisos · ${m.roomsCount} salas · A* local`;
}

function bindEvents() {
  dom.searchInput.addEventListener("input", () => {
    const val = dom.searchInput.value;
    dom.searchClear.hidden = !val;
    const results = searchEntities(state.searchIndex, val, 14);
    renderSearchResults(dom.searchResults, results, (item) => {
      dom.searchResults.hidden = true;
      dom.searchInput.value = item.name;
      dom.searchClear.hidden = false;
      selectEntity(item, true);
    });
  });

  dom.searchInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      dom.searchResults.hidden = true;
      dom.searchInput.blur();
    } else if (ev.key === "Enter") {
      const first = searchEntities(state.searchIndex, dom.searchInput.value, 1)[0];
      if (first) {
        dom.searchResults.hidden = true;
        selectEntity(first, true);
      }
    }
  });

  dom.searchClear.addEventListener("click", () => {
    dom.searchInput.value = "";
    dom.searchClear.hidden = true;
    dom.searchResults.hidden = true;
    dom.searchInput.focus();
  });

  document.addEventListener("click", (ev) => {
    if (!ev.target.closest(".search-box")) {
      dom.searchResults.hidden = true;
    }
  });

  // Atalhos "/" e "Ctrl+K"
  document.addEventListener("keydown", (ev) => {
    if ((ev.key === "/" || (ev.key.toLowerCase() === "k" && (ev.ctrlKey || ev.metaKey))) && document.activeElement !== dom.searchInput) {
      ev.preventDefault();
      dom.searchInput.focus();
      dom.searchInput.select();
    }
  });

  // Filtros de sobrevivência no campus
  dom.filterChips.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-filter]");
    if (!btn) return;
    const cat = btn.getAttribute("data-filter");
    state.activeFilter = state.activeFilter === cat ? null : cat;
    for (const c of dom.filterChips.querySelectorAll("[data-filter]")) {
      c.classList.toggle("is-active", c.getAttribute("data-filter") === state.activeFilter);
    }
    renderer.setFilter(state.activeFilter);
    if (state.activeFilter) {
      showToast(`Filtro ativo: ${btn.textContent.trim()}`);
    }
  });

  // Controlos de zoom
  dom.btnZoomIn.addEventListener("click", () => renderer.zoomBy(0.76));
  dom.btnZoomOut.addEventListener("click", () => renderer.zoomBy(1.3));
  dom.btnZoomReset.addEventListener("click", () => renderer.resetZoom());

  // Modo acessível
  dom.btnAccessible.addEventListener("click", () => {
    prefs = savePrefs({ accessibleOnly: !prefs.accessibleOnly });
    applyPrefsToDom();
    recomputeRoute();
    showToast(prefs.accessibleOnly ? "Modo Acessível ativado (sem escadas)" : "Modo padrão ativado");
  });

  // Tema AMOLED / Claro
  dom.btnTheme.addEventListener("click", () => {
    prefs = savePrefs({ theme: prefs.theme === "amoled" ? "light" : "amoled" });
    applyPrefsToDom();
  });

  // Interruptor manual de animações reduzidas
  dom.btnMotion.addEventListener("click", () => {
    prefs = savePrefs({ motion: prefs.motion === "reduced" ? "auto" : "reduced" });
    applyPrefsToDom();
    showToast(prefs.motion === "reduced" ? "Animações reduzidas" : "Animações restauradas");
  });

  // Importação .ics (preparação Deadliner)
  dom.btnIcs.addEventListener("click", () => dom.icsFileInput.click());
  dom.icsFileInput.addEventListener("change", async () => {
    const file = dom.icsFileInput.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const nextEv = parseNextClassFromIcs(txt);
      if (!nextEv) {
        showToast("Nenhuma aula futura com sala encontrada no .ics.");
        return;
      }
      const match = findEntityByExternalCode(state.searchIndex, nextEv.location);
      if (!match) {
        showToast(`Próxima aula: "${nextEv.summary}" em "${nextEv.location}" (não encontrada neste campus).`);
        return;
      }
      selectEntity(match, true);
      state.destEntity = match;
      recomputeRoute();
      showToast(`Próxima aula: ${nextEv.summary} → ${match.name}`);
    } catch {
      showToast("Erro ao ler o ficheiro .ics.");
    } finally {
      dom.icsFileInput.value = "";
    }
  });
}

async function applyUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const reqCampus = params.get("campus");
  const reqFrom = params.get("from");
  const reqTo = params.get("to");
  const reqAcc = params.get("accessible");

  if (reqAcc === "1" || reqAcc === "true") {
    prefs = savePrefs({ accessibleOnly: true });
    applyPrefsToDom();
  }

  const targetCampus = reqCampus || prefs.lastCampusId || state.manifest.defaultCampusId;
  await switchCampus(targetCampus);

  if (reqFrom) {
    const f = findEntityByExternalCode(state.searchIndex, reqFrom);
    if (f) state.originEntity = f;
  }
  if (reqTo) {
    const t = findEntityByExternalCode(state.searchIndex, reqTo);
    if (t) {
      selectEntity(t, true);
      state.destEntity = t;
    }
  }
  if (state.originEntity && state.destEntity) {
    recomputeRoute();
  }
}

async function boot() {
  applyPrefsToDom();
  bindEvents();
  try {
    state.manifest = await store.loadManifest();
    await applyUrlParams();
  } catch (err) {
    showToast(err.message || "Erro ao inicializar o mapa.");
  }

  if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

boot();
