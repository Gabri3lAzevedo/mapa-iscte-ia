// js/main.js — Controlador v1.0: Pílulas interativas A*, Escala/Bússola HUD, Deep-Links exatos, Info/Emergência & SW Update

import { findIndoorPath, findNearestEntity } from "./astar.js";
import { MapRenderer, floorHasFilterMatch } from "./mapRenderer.js";
import { buildSearchIndex, findEntityByRef, searchEntities } from "./search.js";
import { CampusStore, loadPrefs, parseNextClassFromIcs, savePrefs } from "./store.js";
import { applyThemeToDom, toggleQuickDarkLight } from "./theme.js";
import {
  initRailTooltips,
  openSettingsModal,
  renderBuildingNav,
  renderCampusSwitch,
  renderDetailCard,
  renderFloorTabs,
  renderPaletteGroups,
  renderPinnedList,
  renderRoutePanel,
  renderSearchResults,
  showToast,
} from "./ui.js";

const store = new CampusStore();
let prefs = applyThemeToDom(loadPrefs());

const state = {
  manifest: null,
  campusData: null,
  searchIndex: [],
  viewMode: "overview",
  buildingId: null,
  floorId: null,
  selectedEntity: null,
  originEntity: null,
  destEntity: null,
  route: null,
  plannerOpen: false,
  legendOpen: false,
  sheetCollapsed: false,
  activeFilter: null,
  activeModalCleanup: null,
  paletteOpen: false,
  paletteItems: [],
  paletteIdx: 0,
  searchResults: [],
  searchIdx: -1,
};

const dom = {
  sidebar: document.getElementById("sidebar"),
  btnRailToggle: document.getElementById("btnRailToggle"),
  btnMobileMenu: document.getElementById("btnMobileMenu"),
  campusSwitch: document.getElementById("campusSwitch"),
  btnOpenPalette: document.getElementById("btnOpenPalette"),
  btnOpenPlanner: document.getElementById("btnOpenPlanner"),
  buildingNav: document.getElementById("buildingNav"),
  pinnedList: document.getElementById("pinnedList"),
  btnBackOverview: document.getElementById("btnBackOverview"),
  activeBuildingTitle: document.getElementById("activeBuildingTitle"),
  floorTabs: document.getElementById("floorTabs"),
  schematicBadge: document.getElementById("schematicBadge"),
  overviewHint: document.getElementById("overviewHint"),
  searchInput: document.getElementById("searchInput"),
  searchClear: document.getElementById("searchClear"),
  searchResults: document.getElementById("searchResults"),
  filterChips: document.getElementById("filterChips"),
  floatingStack: document.getElementById("floatingStack"),
  btnSheetToggle: document.getElementById("btnSheetToggle"),
  detailCard: document.getElementById("detailCard"),
  routePanel: document.getElementById("routePanel"),
  mapSvg: document.getElementById("mapSvg"),
  mapScaleHud: document.getElementById("mapScaleHud"),
  scaleCompass: document.getElementById("scaleCompass"),
  scaleBar: document.getElementById("scaleBar"),
  scaleLabel: document.getElementById("scaleLabel"),
  btnZoomIn: document.getElementById("btnZoomIn"),
  btnZoomOut: document.getElementById("btnZoomOut"),
  btnZoomReset: document.getElementById("btnZoomReset"),
  zoomReadout: document.getElementById("zoomReadout"),
  btnOverviewToggle: document.getElementById("btnOverviewToggle"),
  btnLegendToggle: document.getElementById("btnLegendToggle"),
  legendPopover: document.getElementById("legendPopover"),
  mapHoverTip: document.getElementById("mapHoverTip"),
  btnAccessible: document.getElementById("btnAccessible"),
  btnCampusInfo: document.getElementById("btnCampusInfo"),
  btnSettings: document.getElementById("btnSettings"),
  btnQuickTheme: document.getElementById("btnQuickTheme"),
  btnIcs: document.getElementById("btnIcs"),
  icsFileInput: document.getElementById("icsFileInput"),
  backdrop: document.getElementById("backdrop"),
  modalLayer: document.getElementById("modalLayer"),
  settingsShell: document.getElementById("settingsShell"),
  settingsNav: document.getElementById("settingsNav"),
  settingsTitle: document.getElementById("settingsTitle"),
  settingsBody: document.getElementById("settingsBody"),
  settingsFoot: document.getElementById("settingsFoot"),
  settingsPreview: document.getElementById("settingsPreview"),
  btnTogglePreview: document.getElementById("btnTogglePreview"),
  btnModalClose: document.getElementById("btnModalClose"),
  paletteLayer: document.getElementById("paletteLayer"),
  paletteInput: document.getElementById("paletteInput"),
  paletteResults: document.getElementById("paletteResults"),
  railTooltip: document.getElementById("railTooltip"),
  toastStack: document.getElementById("toastStack"),
  statsFooter: document.getElementById("statsFooter"),
  mobileNav: document.getElementById("mobileBottomNav"),
};

const SVG_SUN = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
const SVG_MOON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

const renderer = new MapRenderer(dom.mapSvg, {
  onSelectRoom: (room) => {
    const ent = state.searchIndex.find((e) => e.entityType === "room" && e.id === room.id);
    if (ent) selectEntity(ent, false);
  },
  onSelectPoi: (poi) => {
    const ent = state.searchIndex.find((e) => e.entityType === "poi" && e.id === poi.id);
    if (ent) selectEntity(ent, false);
  },
  onSelectBuilding: (bid) => enterBuilding(bid, { animateFromOverview: true }),
  onJumpRouteSegment: (bid, fid) => {
    if (fid === state.floorId && state.viewMode === "floor") {
      const seg = state.route?.segments?.find((s) => s.floorId === fid);
      if (seg?.points?.length >= 2) renderer.fitPoints(seg.points, true);
      return;
    }
    switchFloorAnimated(fid, { fitRouteSeg: true });
  },
  onBlankClick: () => {
    if (state.selectedEntity) {
      state.selectedEntity = null;
      renderer.setSelected(null);
      updateCards();
    }
    if (state.legendOpen) toggleLegend(false);
  },
  onZoomChange: (pct) => {
    if (dom.zoomReadout) dom.zoomReadout.textContent = `${pct}%`;
  },
  onScaleChange: ({ visible, barPx, label, northAngle }) => {
    dom.mapScaleHud.hidden = !visible;
    if (visible) {
      dom.scaleBar.style.width = `${barPx}px`;
      dom.scaleLabel.textContent = label;
      dom.scaleCompass.style.transform = `rotate(${northAngle || 0}deg)`;
    }
  },
  onHoverInfo: (info) => {
    if (!info) {
      dom.mapHoverTip.classList.remove("is-visible");
      return;
    }
    dom.mapHoverTip.innerHTML = "";
    const st = document.createElement("strong");
    st.textContent = info.title;
    const sp = document.createElement("span");
    sp.textContent = info.sub;
    dom.mapHoverTip.append(st, sp);
    const left = Math.min(window.innerWidth - 255, Math.max(12, info.x + 14));
    const top = Math.min(window.innerHeight - 64, Math.max(66, info.y + 14));
    dom.mapHoverTip.style.left = `${Math.round(left)}px`;
    dom.mapHoverTip.style.top = `${Math.round(top)}px`;
    dom.mapHoverTip.classList.add("is-visible");
  },
});

function toast(msg, opts = {}) {
  showToast(dom.toastStack, msg, opts);
}

function syncPrefsUI() {
  prefs = applyThemeToDom(prefs);
  dom.btnAccessible.classList.toggle("is-active", prefs.accessibleOnly);
  dom.btnAccessible.setAttribute("aria-pressed", String(prefs.accessibleOnly));
  const glyph = dom.btnQuickTheme.querySelector(".theme-glyph");
  if (glyph) glyph.innerHTML = prefs.isDark ? SVG_SUN : SVG_MOON;
  const lbl = dom.btnQuickTheme.querySelector(".footer-btn-text");
  if (lbl) lbl.textContent = prefs.isDark ? "Modo Claro" : "Modo Escuro";
  dom.btnQuickTheme.setAttribute("data-tooltip", prefs.isDark ? "Mudar para claro" : "Mudar para escuro");
  dom.btnRailToggle.setAttribute("data-tooltip", prefs.sidebarCollapsed ? "Expandir barra lateral" : "Modo carril (70px)");
  dom.btnRailToggle.textContent = prefs.sidebarCollapsed ? "›" : "‹";
}

function closeDrawer() {
  dom.sidebar.classList.remove("is-drawer-open");
  updateBackdrop();
}

function openDrawer() {
  if (window.innerWidth >= 900) return;
  dom.sidebar.classList.add("is-drawer-open");
  updateBackdrop();
}

function updateBackdrop() {
  const anyOpen =
    dom.sidebar.classList.contains("is-drawer-open") ||
    dom.modalLayer.classList.contains("is-open") ||
    state.paletteOpen;
  dom.backdrop.classList.toggle("is-open", anyOpen);
}

function toggleLegend(forceState = null) {
  state.legendOpen = forceState !== null ? Boolean(forceState) : !state.legendOpen;
  dom.legendPopover.hidden = !state.legendOpen;
  dom.btnLegendToggle.classList.toggle("is-active", state.legendOpen);
}

function closeModal(revert = true) {
  if (revert && typeof state.activeModalCleanup === "function") {
    state.activeModalCleanup();
    syncPrefsUI();
  }
  state.activeModalCleanup = null;
  dom.modalLayer.classList.remove("is-open");
  updateBackdrop();
}

function openSettings(initialTab = "themes") {
  closeDrawer();
  closePalette();
  const ctrl = openSettingsModal(
    {
      nav: dom.settingsNav,
      title: dom.settingsTitle,
      body: dom.settingsBody,
      foot: dom.settingsFoot,
      preview: dom.settingsPreview,
    },
    prefs,
    {
      initialTab,
      campusData: state.campusData,
      onCommit: (nextDraft) => {
        const accChanged = nextDraft.accessibleOnly !== prefs.accessibleOnly;
        prefs = savePrefs(nextDraft);
        syncPrefsUI();
        if (accChanged) recomputeRoute();
        state.activeModalCleanup = null;
        closeModal(false);
        toast("Definições aplicadas.", { dedupeKey: "settings" });
      },
      onCancel: () => closeModal(true),
      onImportIcs: () => {
        closeModal(true);
        dom.icsFileInput.click();
      },
    }
  );
  state.activeModalCleanup = ctrl.revert;
  dom.modalLayer.classList.add("is-open");
  updateBackdrop();
}

function openPalette() {
  closeDrawer();
  closeModal(true);
  state.paletteOpen = true;
  state.paletteIdx = 0;
  dom.paletteLayer.classList.add("is-open");
  dom.paletteInput.value = "";
  refreshPalette();
  updateBackdrop();
  requestAnimationFrame(() => dom.paletteInput.focus());
}

function closePalette() {
  if (!state.paletteOpen) return;
  state.paletteOpen = false;
  dom.paletteLayer.classList.remove("is-open");
  updateBackdrop();
}

function recordRecent(entity) {
  const cid = state.campusData?.campus?.id;
  if (!cid || !entity?.id) return;
  const prev = prefs.recentByCampus?.[cid] || [];
  const next = [entity.id, ...prev.filter((id) => id !== entity.id)].slice(0, 5);
  prefs = savePrefs({ recentByCampus: { ...(prefs.recentByCampus || {}), [cid]: next } });
}

function getRecentEntities() {
  const cid = state.campusData?.campus?.id;
  const ids = cid ? prefs.recentByCampus?.[cid] || [] : [];
  return ids.map((id) => state.searchIndex.find((e) => e.id === id)).filter(Boolean);
}

function getQuickPlannerEntities() {
  const out = [];
  const seen = new Set();
  for (const ent of [...getRecentEntities(), ...state.searchIndex.filter((e) => e.type === "info" || e.type === "library" || e.type === "food")]) {
    if (!seen.has(ent.id)) {
      seen.add(ent.id);
      out.push(ent);
    }
    if (out.length >= 6) break;
  }
  return out;
}

function findFallbackOrigin(excludeId, preferBuildingId = null) {
  return (
    (preferBuildingId && state.searchIndex.find((e) => e.type === "info" && e.buildingId === preferBuildingId && e.id !== excludeId)) ||
    state.searchIndex.find((e) => e.type === "info" && e.id !== excludeId) ||
    state.searchIndex.find((e) => e.id !== excludeId) ||
    null
  );
}

function refreshPalette() {
  const q = dom.paletteInput.value.trim();
  const campusId = state.campusData?.campus?.id;
  const matches = q ? searchEntities(state.searchIndex, q, 24) : state.searchIndex.slice(0, 10);

  const recentItems = !q
    ? getRecentEntities().slice(0, 4).map((m) => ({
        label: m.name, sub: `${m.buildingName} · ${m.floorCode}`, badge: "Recente",
        run: () => selectEntity(m, true),
      }))
    : [];

  const roomItems = matches.filter((m) => m.entityType === "room").slice(0, 5).map((m) => ({
    label: m.name, sub: `${m.buildingName} · ${m.floorCode}`, badge: m.code,
    run: () => selectEntity(m, true),
  }));

  const poiItems = matches.filter((m) => m.entityType === "poi").slice(0, 4).map((m) => ({
    label: m.name, sub: `${m.buildingName} · ${m.floorCode}`, badge: "POI",
    run: () => selectEntity(m, true),
  }));

  const qLow = q.toLowerCase();
  const bldgItems = (state.campusData?.buildings || [])
    .filter((b) => !qLow || `${b.name} ${b.shortName} ${(b.aliases || []).join(" ")}`.toLowerCase().includes(qLow))
    .slice(0, 3)
    .map((b) => ({
      label: b.name, sub: `${b.floorIds.length} ${b.floorIds.length === 1 ? "piso" : "pisos"} disponíveis`, badge: "Edifício",
      run: () => enterBuilding(b.id, { animateFromOverview: state.viewMode === "overview" }),
    }));

  const otherCampus = state.manifest?.campuses?.find((c) => c.id !== campusId);
  const allActions = [
    { label: "Abrir Planeador de Rotas (De → Para)", sub: "Calcular trajeto multi-piso ou POI mais próximo", badge: "Rota", run: openPlanner },
    { label: "Transportes, Estacionamento & Emergência", sub: "Metro, Comboio, parques gratuitos e contactos SOS", badge: "Info", run: () => openSettings("info") },
    { label: "Abrir Definições & 9 Temas", sub: "Temas Meia-Noite, Slate, Nord, Vidro e Live Preview", badge: "Ação", run: () => openSettings("themes") },
    { label: prefs.accessibleOnly ? "Desativar Modo Acessível" : "Ativar Modo Acessível (Sem Escadas)", sub: "Rotas apenas por elevadores e rampas", badge: "Ação", run: toggleAccessible },
    { label: "Vista Geral do Campus", sub: "Mapa interativo de todos os edifícios", badge: "Ação", run: showOverview },
    { label: "Importar Horário .ics (Próxima Aula)", sub: "Compatível com Deadliner e Fénix+", badge: "Ação", run: () => dom.icsFileInput.click() },
    ...(otherCampus ? [{ label: `Mudar para ${otherCampus.name}`, sub: otherCampus.address, badge: "Campus", run: () => switchCampus(otherCampus.id) }] : []),
  ];
  const actionItems = allActions.filter((a) => !qLow || `${a.label} ${a.sub}`.toLowerCase().includes(qLow)).slice(0, 4);

  state.paletteItems = renderPaletteGroups(
    dom.paletteResults,
    [
      { title: "Visitados Recentemente", items: recentItems },
      { title: "Salas & Auditórios", items: roomItems },
      { title: "POIs & Sobrevivência", items: poiItems },
      { title: "Edifícios", items: bldgItems },
      { title: "Ações Rápidas", items: actionItems },
    ],
    state.paletteIdx,
    (item) => { closePalette(); item.run(); },
    () => { closePalette(); showOverview(); }
  );
  if (state.paletteIdx >= state.paletteItems.length) {
    state.paletteIdx = Math.max(0, state.paletteItems.length - 1);
  }
}

function openPlanner() {
  closeDrawer();
  state.plannerOpen = true;
  state.sheetCollapsed = false;
  dom.btnOpenPlanner.classList.add("is-active");
  updateCards();
  const firstEmpty = dom.routePanel.querySelector("input");
  if (firstEmpty) requestAnimationFrame(() => firstEmpty.focus());
}

async function switchCampus(campusId, { resetRoute = true, startInOverview = true } = {}) {
  renderer.cancelTransition();
  const campusData = await store.loadCampus(campusId);
  state.campusData = campusData;
  state.searchIndex = buildSearchIndex(campusData);
  state.viewMode = startInOverview ? "overview" : "floor";
  state.buildingId = campusData.campus.defaultBuildingId;
  state.floorId = campusData.campus.defaultFloorId;
  state.selectedEntity = null;
  state.sheetCollapsed = false;
  if (resetRoute) {
    state.originEntity = null;
    state.destEntity = null;
    state.route = null;
    state.plannerOpen = false;
    dom.btnOpenPlanner.classList.remove("is-active");
    renderer.setRoute(null);
  }
  prefs = savePrefs({ lastCampusId: campusData.campus.id });

  renderCampusSwitch(dom.campusSwitch, state.manifest.campuses, campusData.campus.id, (id) => {
    switchCampus(id, { startInOverview: true }).catch((err) => toast(err.message, { type: "error", dedupeKey: "campus" }));
  });

  renderNavigation();
  renderCurrentView(true);
  renderPins();
  updateCards();
  updateStats();
}

function showOverview() {
  closeDrawer();
  if (state.viewMode === "overview") {
    renderer.resetZoom(true);
    return;
  }
  renderer.transitionToOverview(() => {
    state.viewMode = "overview";
    renderNavigation();
    renderCurrentView(true);
    updateCards();
  });
}

function pickBestFloorForBuilding(building) {
  const matchingSeg = (state.route?.segments || []).find((s) => s.buildingId === building.id);
  if (matchingSeg) return matchingSeg.floorId;
  if (state.activeFilter) {
    const withMatch = building.floorIds.find(
      (fid) => floorHasFilterMatch(state.campusData.floors[fid], state.activeFilter) > 0
    );
    if (withMatch) return withMatch;
  }
  if (building.id === state.campusData.campus.defaultBuildingId && building.floorIds.includes(state.campusData.campus.defaultFloorId)) {
    return state.campusData.campus.defaultFloorId;
  }
  return building.floorIds[0];
}

function enterBuilding(bid, { animateFromOverview = false, floorIdOverride = null, afterRender = null } = {}) {
  const b = state.campusData.buildings.find((x) => x.id === bid);
  if (!b) return;
  closeDrawer();

  const targetFloorId = floorIdOverride && b.floorIds.includes(floorIdOverride)
    ? floorIdOverride
    : pickBestFloorForBuilding(b);

  const commit = () => {
    state.viewMode = "floor";
    state.buildingId = bid;
    state.floorId = targetFloorId;
    renderNavigation();
    renderCurrentView(true);
    updateCards();
    if (typeof afterRender === "function") afterRender();
  };

  if (animateFromOverview && state.viewMode === "overview") {
    renderer.transitionToBuilding(bid, commit);
  } else {
    renderer.cancelTransition();
    commit();
  }
}

function switchFloorAnimated(targetFloorId, { fitRouteSeg = false } = {}) {
  const curFloor = state.campusData.floors[state.floorId];
  const nxtFloor = state.campusData.floors[targetFloorId];
  if (!nxtFloor) return;
  const dir = curFloor ? Math.sign((nxtFloor.level ?? 0) - (curFloor.level ?? 0)) : 0;

  renderer.animateFloorSwitch(dir, () => {
    state.viewMode = "floor";
    state.buildingId = nxtFloor.buildingId;
    state.floorId = targetFloorId;
    renderNavigation();
    renderCurrentView(true);
    updateCards();
    if (fitRouteSeg && state.route) {
      const seg = state.route.segments.find((s) => s.floorId === targetFloorId);
      if (seg?.points?.length >= 2) renderer.fitPoints(seg.points, true);
    }
  });
}

function stepFloor(delta) {
  if (state.viewMode !== "floor") return;
  const b = state.campusData?.buildings?.find((x) => x.id === state.buildingId);
  if (!b) return;
  const idx = b.floorIds.indexOf(state.floorId);
  const nextIdx = idx + delta;
  if (nextIdx >= 0 && nextIdx < b.floorIds.length) {
    switchFloorAnimated(b.floorIds[nextIdx]);
  }
}

function renderNavigation() {
  const { buildings, floors } = state.campusData;
  const activeBuilding = buildings.find((b) => b.id === state.buildingId) || buildings[0];
  state.buildingId = activeBuilding.id;
  if (!activeBuilding.floorIds.includes(state.floorId)) {
    state.floorId = activeBuilding.floorIds[0];
  }

  renderBuildingNav(
    dom.buildingNav,
    state.campusData,
    state.buildingId,
    state.viewMode === "overview",
    showOverview,
    (bid) => enterBuilding(bid, { animateFromOverview: state.viewMode === "overview" })
  );

  dom.btnOverviewToggle.classList.toggle("is-active", state.viewMode === "overview");

  if (state.viewMode === "overview") {
    dom.btnBackOverview.hidden = true;
    dom.activeBuildingTitle.textContent = `Vista Geral — ${state.campusData.campus.shortName}`;
    dom.floorTabs.innerHTML = "";
    dom.floorTabs.hidden = true;
    dom.schematicBadge.hidden = true;
  } else {
    dom.btnBackOverview.hidden = false;
    dom.btnBackOverview.textContent = `← ${state.campusData.campus.shortName}`;
    dom.activeBuildingTitle.textContent = activeBuilding.shortName || activeBuilding.name;
    dom.floorTabs.hidden = false;
    const routeFloorIds = new Set((state.route?.segments || []).map((s) => s.floorId));
    renderFloorTabs(dom.floorTabs, floors, activeBuilding.floorIds, state.floorId, routeFloorIds, (fid) => {
      if (fid !== state.floorId) switchFloorAnimated(fid);
    });
  }

  updateOverviewHint();
}

function updateOverviewHint() {
  const show = state.viewMode === "overview" && !state.route && !state.selectedEntity && !state.plannerOpen;
  dom.overviewHint.hidden = !show;
}

function renderCurrentView(resetView = true) {
  if (state.viewMode === "overview") {
    renderer.renderCampusOverview(state.campusData);
    return;
  }
  const floor = state.campusData.floors[state.floorId];
  if (!floor) return;
  dom.schematicBadge.hidden = !floor.schematic;
  renderer.renderFloor(floor, { resetView });
}

function getPinnedIds() {
  const cid = state.campusData?.campus?.id;
  return cid ? [...(prefs.pinnedByCampus?.[cid] || [])] : [];
}

function setPinnedIds(ids) {
  const cid = state.campusData?.campus?.id;
  if (!cid) return;
  prefs = savePrefs({ pinnedByCampus: { ...(prefs.pinnedByCampus || {}), [cid]: ids } });
  renderPins();
  updateCards();
}

function renderPins() {
  const entities = getPinnedIds().map((id) => state.searchIndex.find((e) => e.id === id)).filter(Boolean);
  renderPinnedList(dom.pinnedList, entities, {
    onOpen: (ent) => { closeDrawer(); selectEntity(ent, true); },
    onRemove: (ent) => {
      const prev = getPinnedIds();
      setPinnedIds(prev.filter((id) => id !== ent.id));
      toast(`"${ent.name}" removido dos guardados.`, {
        type: "warn", dedupeKey: "pin", undoLabel: "Desfazer", onUndo: () => setPinnedIds(prev),
      });
    },
    onReorder: (newOrder) => setPinnedIds(newOrder),
    onOpenSearch: openPalette,
  });
}

function selectEntity(entity, shouldFocus = true) {
  state.selectedEntity = entity;
  state.sheetCollapsed = false;
  recordRecent(entity);
  const finishFocus = () => {
    renderer.setSelected(entity.id);
    if (shouldFocus && entity.center) renderer.focusPoint(entity.center, 2.25);
    updateCards();
  };

  if (state.viewMode === "overview") {
    enterBuilding(entity.buildingId, {
      animateFromOverview: true,
      floorIdOverride: entity.floorId,
      afterRender: finishFocus,
    });
    return;
  }

  if (entity.buildingId !== state.buildingId || entity.floorId !== state.floorId) {
    state.buildingId = entity.buildingId;
    state.floorId = entity.floorId;
    renderNavigation();
    renderCurrentView(true);
  }
  finishFocus();
}

function routeToNearestCategory(fromEntity, category, label) {
  const origin = fromEntity || state.selectedEntity || findFallbackOrigin(null, state.buildingId);
  if (!origin) return;
  const candidates = state.searchIndex.filter(
    (e) =>
      e.id !== origin.id &&
      (e.type === category ||
        e.tags?.includes(category) ||
        (category === "quiet_study" && (e.type === "library" || e.type === "study")))
  );
  if (!candidates.length) {
    toast(`Sem "${label}" mapeado neste campus.`, { type: "warn", dedupeKey: "route" });
    return;
  }
  const found = findNearestEntity(state.campusData, origin.nodeIds, candidates, {
    accessibleOnly: prefs.accessibleOnly,
  });
  if (!found || !found.entity) {
    toast(`Não foi possível traçar rota para "${label}".`, { type: "warn", dedupeKey: "route" });
    return;
  }
  state.originEntity = origin;
  state.destEntity = found.entity;
  state.plannerOpen = true;
  state.sheetCollapsed = false;
  dom.btnOpenPlanner.classList.add("is-active");
  recomputeRoute();
  toast(`${found.entity.name} (${found.route.distanceM} m)`, { dedupeKey: "route" });
}

function recomputeRoute() {
  if (!state.originEntity || !state.destEntity) {
    state.route = null;
    renderer.setRoute(null);
    renderNavigation();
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
  if (state.route) {
    const startFloorId = state.originEntity.floorId;
    if (state.viewMode !== "floor" || state.floorId !== startFloorId) {
      state.viewMode = "floor";
      state.buildingId = state.originEntity.buildingId;
      state.floorId = startFloorId;
      renderCurrentView(true);
    }
    const seg = state.route.segments.find((s) => s.floorId === startFloorId);
    if (seg?.points?.length >= 2) renderer.fitPoints(seg.points, true);
  }
  renderNavigation();
  updateCards();
}

function updateCards() {
  updateOverviewHint();
  const pinnedIds = getPinnedIds();
  renderDetailCard(dom.detailCard, state.selectedEntity, {
    isPinned: Boolean(state.selectedEntity && pinnedIds.includes(state.selectedEntity.id)),
    onTogglePin: (ent) => {
      const cur = getPinnedIds();
      if (cur.includes(ent.id)) {
        setPinnedIds(cur.filter((id) => id !== ent.id));
        toast(`"${ent.name}" removido dos guardados.`, { type: "warn", dedupeKey: "pin" });
      } else {
        setPinnedIds([ent.id, ...cur]);
        toast(`"${ent.name}" guardado nos favoritos.`, { dedupeKey: "pin" });
      }
    },
    onSetOrigin: (ent) => {
      state.originEntity = ent;
      state.plannerOpen = true;
      state.sheetCollapsed = false;
      dom.btnOpenPlanner.classList.add("is-active");
      recomputeRoute();
      toast(`Origem definida: ${ent.name}`, { dedupeKey: "route" });
    },
    onSetDest: (ent) => {
      state.destEntity = ent;
      state.plannerOpen = true;
      state.sheetCollapsed = false;
      dom.btnOpenPlanner.classList.add("is-active");
      if (!state.originEntity) {
        const fallback = findFallbackOrigin(ent.id, ent.buildingId);
        if (fallback) {
          state.originEntity = fallback;
          toast(`Origem automática: ${fallback.name}`, { type: "warn", dedupeKey: "route" });
        }
      }
      recomputeRoute();
    },
    onNearest: routeToNearestCategory,
    onCopyLink: (ent, btn) => {
      const url = new URL(window.location.href);
      url.search = "";
      url.searchParams.set("campus", state.campusData.campus.id);
      url.searchParams.set("to", ent.shareRef || ent.id);
      if (state.originEntity) url.searchParams.set("from", state.originEntity.shareRef || state.originEntity.id);
      if (prefs.accessibleOnly) url.searchParams.set("accessible", "1");
      navigator.clipboard?.writeText(url.toString()).then(
        () => { btn.textContent = "Copiado"; setTimeout(() => (btn.textContent = "Link"), 1400); toast("Link direto copiado.", { dedupeKey: "link" }); },
        () => toast("Não foi possível copiar automaticamente.", { type: "error", dedupeKey: "link" })
      );
    },
    onClose: () => { state.selectedEntity = null; renderer.setSelected(null); updateCards(); },
  });

  renderRoutePanel(dom.routePanel, {
    isOpen: state.plannerOpen,
    origin: state.originEntity,
    dest: state.destEntity,
    route: state.route,
    accessibleOnly: prefs.accessibleOnly,
    activeFloorId: state.floorId,
    searchIndex: state.searchIndex,
    quickEntities: getQuickPlannerEntities(),
    onPickOrigin: (ent) => { state.originEntity = ent; recomputeRoute(); },
    onPickDest: (ent) => { state.destEntity = ent; recomputeRoute(); },
    onNearest: routeToNearestCategory,
    onJumpFloor: (bid, fid) => {
      if (fid === state.floorId && state.viewMode === "floor") {
        const seg = state.route?.segments?.find((s) => s.floorId === fid);
        if (seg?.points?.length >= 2) renderer.fitPoints(seg.points, true);
        return;
      }
      switchFloorAnimated(fid, { fitRouteSeg: true });
    },
    onSwap: () => {
      [state.originEntity, state.destEntity] = [state.destEntity, state.originEntity];
      recomputeRoute();
    },
    onClear: () => {
      const prevOrigin = state.originEntity;
      const prevDest = state.destEntity;
      const hadRoute = Boolean(prevOrigin || prevDest);
      state.originEntity = null;
      state.destEntity = null;
      state.route = null;
      state.plannerOpen = false;
      state.sheetCollapsed = false;
      dom.btnOpenPlanner.classList.remove("is-active");
      renderer.setRoute(null);
      renderNavigation();
      updateCards();
      if (hadRoute) {
        toast("Rota limpa.", {
          type: "warn", dedupeKey: "route", undoLabel: "Desfazer",
          onUndo: () => {
            state.originEntity = prevOrigin;
            state.destEntity = prevDest;
            state.plannerOpen = true;
            dom.btnOpenPlanner.classList.add("is-active");
            recomputeRoute();
          },
        });
      }
    },
  });

  const hasVisibleCard = !dom.routePanel.hidden || !dom.detailCard.hidden;
  dom.btnSheetToggle.hidden = !hasVisibleCard;
  dom.floatingStack.classList.toggle("is-collapsed", hasVisibleCard && state.sheetCollapsed);
}

function updateStats() {
  const m = state.manifest.campuses.find((c) => c.id === state.campusData.campus.id);
  if (!m) return;
  dom.statsFooter.textContent = `${m.name} · ${m.buildingsCount} edifícios · ${m.floorsCount} pisos · ${m.roomsCount} salas`;
}

function toggleAccessible() {
  prefs = savePrefs({ accessibleOnly: !prefs.accessibleOnly });
  syncPrefsUI();
  recomputeRoute();
  toast(prefs.accessibleOnly ? "Modo Acessível ativo (sem escadas)." : "Modo padrão restaurado.", { dedupeKey: "acc" });
}

function pickInlineSearchItem(item) {
  dom.searchResults.hidden = true;
  dom.searchInput.value = item.name;
  dom.searchClear.hidden = false;
  state.searchIdx = -1;
  selectEntity(item, true);
}

function refreshInlineSearch() {
  const val = dom.searchInput.value;
  dom.searchClear.hidden = !val;
  state.searchResults = searchEntities(state.searchIndex, val, 12);
  if (state.searchIdx >= state.searchResults.length) state.searchIdx = -1;
  renderSearchResults(dom.searchResults, state.searchResults, pickInlineSearchItem, state.searchIdx);
}

function bindEvents() {
  initRailTooltips(dom.railTooltip);

  dom.btnRailToggle.addEventListener("click", () => {
    prefs = savePrefs({ sidebarCollapsed: !prefs.sidebarCollapsed });
    syncPrefsUI();
  });

  dom.btnMobileMenu.addEventListener("click", openDrawer);
  dom.btnBackOverview.addEventListener("click", showOverview);
  dom.btnOpenPalette.addEventListener("click", openPalette);
  dom.btnOpenPlanner.addEventListener("click", () => {
    if (state.plannerOpen && !state.route) {
      state.plannerOpen = false;
      dom.btnOpenPlanner.classList.remove("is-active");
      updateCards();
    } else {
      openPlanner();
    }
  });
  dom.btnCampusInfo.addEventListener("click", () => openSettings("info"));
  dom.btnSettings.addEventListener("click", () => openSettings("themes"));
  dom.btnAccessible.addEventListener("click", toggleAccessible);
  dom.btnLegendToggle.addEventListener("click", () => toggleLegend());

  dom.btnSheetToggle.addEventListener("click", () => {
    state.sheetCollapsed = !state.sheetCollapsed;
    dom.floatingStack.classList.toggle("is-collapsed", state.sheetCollapsed);
  });

  dom.btnQuickTheme.addEventListener("click", () => {
    prefs = savePrefs(toggleQuickDarkLight(prefs));
    syncPrefsUI();
    toast(prefs.isDark ? `Tema escuro: ${prefs.theme}` : `Tema claro: ${prefs.theme}`, { dedupeKey: "theme" });
  });

  dom.btnTogglePreview.addEventListener("click", () => {
    const hidden = dom.settingsShell.classList.toggle("no-preview");
    dom.btnTogglePreview.classList.toggle("is-active", !hidden);
  });

  dom.btnModalClose.addEventListener("click", () => closeModal(true));
  dom.backdrop.addEventListener("click", () => { closeDrawer(); closePalette(); closeModal(true); });

  dom.searchInput.addEventListener("input", () => {
    state.searchIdx = 0;
    refreshInlineSearch();
  });

  dom.searchInput.addEventListener("keydown", (ev) => {
    if (!state.searchResults.length) return;
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      state.searchIdx = (state.searchIdx + 1) % state.searchResults.length;
      renderSearchResults(dom.searchResults, state.searchResults, pickInlineSearchItem, state.searchIdx);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      state.searchIdx = (state.searchIdx - 1 + state.searchResults.length) % state.searchResults.length;
      renderSearchResults(dom.searchResults, state.searchResults, pickInlineSearchItem, state.searchIdx);
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const target = state.searchResults[Math.max(0, state.searchIdx)];
      if (target) pickInlineSearchItem(target);
    }
  });

  dom.searchClear.addEventListener("click", () => {
    dom.searchInput.value = "";
    dom.searchClear.hidden = true;
    dom.searchResults.hidden = true;
    state.searchResults = [];
    state.searchIdx = -1;
    dom.searchInput.focus();
  });

  document.addEventListener("click", (ev) => {
    if (!ev.target.closest(".search-box")) dom.searchResults.hidden = true;
  });

  dom.paletteInput.addEventListener("input", () => { state.paletteIdx = 0; refreshPalette(); });
  dom.paletteInput.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" && state.paletteItems.length) {
      ev.preventDefault(); state.paletteIdx = (state.paletteIdx + 1) % state.paletteItems.length; refreshPalette();
    } else if (ev.key === "ArrowUp" && state.paletteItems.length) {
      ev.preventDefault(); state.paletteIdx = (state.paletteIdx - 1 + state.paletteItems.length) % state.paletteItems.length; refreshPalette();
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const chosen = state.paletteItems[state.paletteIdx];
      if (chosen) { closePalette(); chosen.run(); }
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.repeat) return;
    const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      if (state.paletteOpen) closePalette(); else openPalette();
      return;
    }

    if (ev.altKey && ev.key.toLowerCase() === "t") {
      ev.preventDefault();
      prefs = savePrefs(toggleQuickDarkLight(prefs));
      syncPrefsUI();
      return;
    }

    if (ev.key === "Escape") {
      if (state.paletteOpen) { closePalette(); return; }
      if (dom.modalLayer.classList.contains("is-open")) { closeModal(true); return; }
      if (dom.sidebar.classList.contains("is-drawer-open")) { closeDrawer(); return; }
      if (!dom.searchResults.hidden) { dom.searchResults.hidden = true; return; }
      if (state.legendOpen) { toggleLegend(false); return; }
      if (state.selectedEntity) { state.selectedEntity = null; renderer.setSelected(null); updateCards(); return; }
      if (state.plannerOpen && !state.route) {
        state.plannerOpen = false;
        dom.btnOpenPlanner.classList.remove("is-active");
        updateCards();
      }
      return;
    }

    if (inInput) return;

    if (ev.key === "/") {
      ev.preventDefault(); dom.searchInput.focus(); dom.searchInput.select();
    } else if (ev.key === "?") {
      ev.preventDefault(); openSettings("shortcuts");
    } else if (ev.key.toLowerCase() === "r") {
      ev.preventDefault(); openPlanner();
    } else if (ev.key.toLowerCase() === "g") {
      ev.preventDefault();
      if (state.viewMode === "overview") enterBuilding(state.buildingId, { animateFromOverview: true });
      else showOverview();
    } else if (ev.key === "[") {
      ev.preventDefault(); stepFloor(-1);
    } else if (ev.key === "]") {
      ev.preventDefault(); stepFloor(1);
    } else if (ev.key === "+" || ev.key === "=") {
      ev.preventDefault(); renderer.zoomBy(0.76);
    } else if (ev.key === "-") {
      ev.preventDefault(); renderer.zoomBy(1.3);
    } else if (ev.key === "0") {
      ev.preventDefault(); renderer.resetZoom(true);
    }
  });

  dom.filterChips.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-filter]");
    if (!btn) return;
    const cat = btn.getAttribute("data-filter");
    state.activeFilter = state.activeFilter === cat ? null : cat;
    for (const c of dom.filterChips.querySelectorAll("[data-filter]")) {
      c.classList.toggle("is-active", c.getAttribute("data-filter") === state.activeFilter);
    }
    renderer.setFilter(state.activeFilter);

    if (state.activeFilter && state.viewMode === "floor") {
      const curFloor = state.campusData.floors[state.floorId];
      const countHere = floorHasFilterMatch(curFloor, state.activeFilter);
      if (countHere === 0) {
        const b = state.campusData.buildings.find((x) => x.id === state.buildingId);
        const altFloorId = b?.floorIds.find((fid) => floorHasFilterMatch(state.campusData.floors[fid], state.activeFilter) > 0);
        if (altFloorId) {
          switchFloorAnimated(altFloorId);
          toast(`Movido para ${state.campusData.floors[altFloorId].code} (${btn.textContent.trim()} disponível).`, { dedupeKey: "filter" });
        } else {
          toast(`Sem "${btn.textContent.trim()}" neste edifício.`, {
            type: "warn",
            dedupeKey: "filter",
            actionLabel: "Ver no Campus",
            onAction: showOverview,
          });
        }
      }
    }
  });

  dom.btnZoomIn.addEventListener("click", () => renderer.zoomBy(0.76));
  dom.btnZoomOut.addEventListener("click", () => renderer.zoomBy(1.3));
  dom.btnZoomReset.addEventListener("click", () => renderer.resetZoom(true));
  dom.zoomReadout.addEventListener("click", () => renderer.resetZoom(true));
  dom.btnOverviewToggle.addEventListener("click", () => {
    if (state.viewMode === "overview") enterBuilding(state.buildingId, { animateFromOverview: true });
    else showOverview();
  });

  dom.mobileNav.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-mob]");
    if (!btn) return;
    const act = btn.getAttribute("data-mob");
    if (act === "drawer") openDrawer();
    else if (act === "palette") openPalette();
    else if (act === "planner") openPlanner();
    else if (act === "overview") { if (state.viewMode === "overview") enterBuilding(state.buildingId, { animateFromOverview: true }); else showOverview(); }
    else if (act === "settings") openSettings("themes");
  });

  dom.btnIcs.addEventListener("click", () => dom.icsFileInput.click());
  dom.icsFileInput.addEventListener("change", async () => {
    const file = dom.icsFileInput.files?.[0];
    if (!file) return;
    try {
      const nextEv = parseNextClassFromIcs(await file.text());
      if (!nextEv) { toast("Nenhuma aula futura com sala encontrada no .ics.", { type: "warn", dedupeKey: "ics" }); return; }
      const match = findEntityByRef(state.searchIndex, nextEv.location);
      if (!match) { toast(`Próxima aula: "${nextEv.summary}" em "${nextEv.location}" (outro campus).`, { type: "warn", dedupeKey: "ics" }); return; }
      selectEntity(match, true);
      state.destEntity = match;
      if (!state.originEntity) {
        state.originEntity = findFallbackOrigin(match.id, match.buildingId);
      }
      state.plannerOpen = true;
      state.sheetCollapsed = false;
      dom.btnOpenPlanner.classList.add("is-active");
      recomputeRoute();
      toast(`Próxima aula: ${nextEv.summary} → ${match.name}`, { dedupeKey: "ics" });
    } catch {
      toast("Erro ao ler o ficheiro .ics.", { type: "error", dedupeKey: "ics" });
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
    syncPrefsUI();
  }

  const hasDeepLink = Boolean(reqTo || reqFrom);
  await switchCampus(reqCampus || prefs.lastCampusId || state.manifest.defaultCampusId, {
    startInOverview: !hasDeepLink,
  });

  if (reqFrom) {
    const f = findEntityByRef(state.searchIndex, reqFrom);
    if (f) state.originEntity = f;
  }
  if (reqTo) {
    const t = findEntityByRef(state.searchIndex, reqTo);
    if (t) { selectEntity(t, true); state.destEntity = t; }
  }
  if (state.originEntity && state.destEntity) {
    state.plannerOpen = true;
    dom.btnOpenPlanner.classList.add("is-active");
    recomputeRoute();
  }
}

async function boot() {
  syncPrefsUI();
  bindEvents();
  try {
    state.manifest = await store.loadManifest();
    await applyUrlParams();
  } catch (err) {
    toast(err.message || "Erro ao inicializar o mapa.", { type: "error" });
  }

  if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
    navigator.serviceWorker.addEventListener("message", (ev) => {
      if (ev.data?.type === "SW_UPDATED") {
        toast("Nova versão do Mapa ISCTE disponível.", {
          dedupeKey: "sw-upd",
          actionLabel: "Atualizar",
          onAction: () => window.location.reload(),
          duration: 8000,
        });
      }
    });
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

boot();
