// js/main.js — Controlador v0.4: Vista Geral Primeiro, Transição GPU, Teclado na Pesquisa & Fixes

import { findIndoorPath } from "./astar.js";
import { MapRenderer, floorHasFilterMatch } from "./mapRenderer.js";
import { buildSearchIndex, findEntityByExternalCode, searchEntities } from "./search.js";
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
  detailCard: document.getElementById("detailCard"),
  routePanel: document.getElementById("routePanel"),
  mapSvg: document.getElementById("mapSvg"),
  btnZoomIn: document.getElementById("btnZoomIn"),
  btnZoomOut: document.getElementById("btnZoomOut"),
  btnZoomReset: document.getElementById("btnZoomReset"),
  zoomReadout: document.getElementById("zoomReadout"),
  btnOverviewToggle: document.getElementById("btnOverviewToggle"),
  btnAccessible: document.getElementById("btnAccessible"),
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
  onZoomChange: (pct) => {
    if (dom.zoomReadout) dom.zoomReadout.textContent = `${pct}%`;
  },
});

function toast(msg, opts = {}) {
  showToast(dom.toastStack, msg, opts);
}

function syncPrefsUI() {
  prefs = applyThemeToDom(prefs);
  dom.btnAccessible.classList.toggle("is-active", prefs.accessibleOnly);
  dom.btnAccessible.setAttribute("aria-pressed", String(prefs.accessibleOnly));
  dom.btnQuickTheme.querySelector(".theme-glyph").textContent = prefs.isDark ? "☀" : "☾";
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
      onCommit: (nextDraft) => {
        const accChanged = nextDraft.accessibleOnly !== prefs.accessibleOnly;
        prefs = savePrefs(nextDraft);
        syncPrefsUI();
        if (accChanged) recomputeRoute();
        state.activeModalCleanup = null;
        closeModal(false);
        toast("Definições aplicadas.");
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

function refreshPalette() {
  const q = dom.paletteInput.value.trim();
  const campusId = state.campusData?.campus?.id;
  const matches = q ? searchEntities(state.searchIndex, q, 24) : state.searchIndex.slice(0, 12);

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
      label: b.name, sub: `${b.floorIds.length} pisos disponíveis`, badge: "Edifício",
      run: () => enterBuilding(b.id, { animateFromOverview: state.viewMode === "overview" }),
    }));

  const otherCampus = state.manifest?.campuses?.find((c) => c.id !== campusId);
  const allActions = [
    { label: "Abrir Definições & 9 Temas", sub: "Temas Meia-Noite, Slate, Nord, Vidro e Live Preview", badge: "Ação", run: () => openSettings("themes") },
    { label: prefs.accessibleOnly ? "Desativar Modo Acessível" : "Ativar Modo Acessível (Sem Escadas)", sub: "Rotas apenas por elevadores e rampas", badge: "Ação", run: toggleAccessible },
    { label: "Vista Geral do Campus", sub: "Mapa interativo de todos os edifícios", badge: "Ação", run: showOverview },
    { label: "Importar Horário .ics (Próxima Aula)", sub: "Compatível com Deadliner e Fénix+", badge: "Ação", run: () => dom.icsFileInput.click() },
    ...(otherCampus ? [{ label: `Mudar para ${otherCampus.name}`, sub: otherCampus.address, badge: "Campus", run: () => switchCampus(otherCampus.id) }] : []),
  ];
  const actionItems = allActions.filter((a) => !qLow || `${a.label} ${a.sub}`.toLowerCase().includes(qLow)).slice(0, 3);

  state.paletteItems = renderPaletteGroups(
    dom.paletteResults,
    [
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

async function switchCampus(campusId, { resetRoute = true, startInOverview = true } = {}) {
  renderer.cancelTransition();
  const campusData = await store.loadCampus(campusId);
  state.campusData = campusData;
  state.searchIndex = buildSearchIndex(campusData);
  state.viewMode = startInOverview ? "overview" : "floor";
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
    switchCampus(id, { startInOverview: true }).catch((err) => toast(err.message, { type: "error" }));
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
  // 1) Se há rota a passar por este edifício, abrir nesse piso
  const matchingSeg = (state.route?.segments || []).find((s) => s.buildingId === building.id);
  if (matchingSeg) return matchingSeg.floorId;
  // 2) Se há filtro ativo, abrir no 1.º piso deste edifício com resultados
  if (state.activeFilter) {
    const withMatch = building.floorIds.find(
      (fid) => floorHasFilterMatch(state.campusData.floors[fid], state.activeFilter) > 0
    );
    if (withMatch) return withMatch;
  }
  // 3) Se for o edifício padrão do campus, abrir no piso padrão (ex.: Piso 1 no Ed. 1)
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
      state.floorId = fid;
      renderNavigation();
      renderCurrentView(true);
      updateCards();
    });
  }

  updateOverviewHint();
}

function updateOverviewHint() {
  const show = state.viewMode === "overview" && !state.route && !state.selectedEntity;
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
        type: "warn", undoLabel: "Desfazer", onUndo: () => setPinnedIds(prev),
      });
    },
    onReorder: (newOrder) => setPinnedIds(newOrder),
    onOpenSearch: openPalette,
  });
}

function selectEntity(entity, shouldFocus = true) {
  state.selectedEntity = entity;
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
  renderNavigation();
  updateCards();

  if (state.route && (state.viewMode !== "floor" || state.originEntity.floorId !== state.floorId)) {
    state.viewMode = "floor";
    state.buildingId = state.originEntity.buildingId;
    state.floorId = state.originEntity.floorId;
    renderNavigation();
    renderCurrentView(true);
  }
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
        toast(`"${ent.name}" removido dos guardados.`, { type: "warn" });
      } else {
        setPinnedIds([ent.id, ...cur]);
        toast(`"${ent.name}" guardado nos favoritos.`);
      }
    },
    onSetOrigin: (ent) => {
      state.originEntity = ent;
      recomputeRoute();
      toast(`Origem definida: ${ent.name}`);
    },
    onSetDest: (ent) => {
      state.destEntity = ent;
      if (!state.originEntity) {
        const fallback =
          state.searchIndex.find((e) => e.type === "info" && e.buildingId === ent.buildingId && e.id !== ent.id) ||
          state.searchIndex.find((e) => e.type === "info" && e.id !== ent.id) ||
          state.searchIndex.find((e) => e.id !== ent.id);
        if (fallback) {
          state.originEntity = fallback;
          toast(`Origem automática: ${fallback.name}`, { type: "warn" });
        } else {
          toast("Seleciona também um ponto de origem no mapa.", { type: "warn" });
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
        () => { btn.textContent = "Copiado"; setTimeout(() => (btn.textContent = "Link"), 1400); toast("Link direto copiado."); },
        () => toast("Não foi possível copiar automaticamente.", { type: "error" })
      );
    },
    onClose: () => { state.selectedEntity = null; renderer.setSelected(null); updateCards(); },
  });

  renderRoutePanel(dom.routePanel, {
    origin: state.originEntity,
    dest: state.destEntity,
    route: state.route,
    accessibleOnly: prefs.accessibleOnly,
    activeFloorId: state.floorId,
    onJumpFloor: (bid, fid) => {
      state.viewMode = "floor";
      state.buildingId = bid;
      state.floorId = fid;
      renderNavigation();
      renderCurrentView(true);
      updateCards();
    },
    onSwap: () => {
      [state.originEntity, state.destEntity] = [state.destEntity, state.originEntity];
      recomputeRoute();
    },
    onClear: () => {
      const prevOrigin = state.originEntity;
      const prevDest = state.destEntity;
      state.originEntity = null;
      state.destEntity = null;
      state.route = null;
      renderer.setRoute(null);
      renderNavigation();
      updateCards();
      toast("Rota limpa.", {
        type: "warn", undoLabel: "Desfazer",
        onUndo: () => { state.originEntity = prevOrigin; state.destEntity = prevDest; recomputeRoute(); },
      });
    },
  });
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
  toast(prefs.accessibleOnly ? "Modo Acessível ativo (sem escadas)." : "Modo padrão restaurado.");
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
  dom.btnSettings.addEventListener("click", () => openSettings("themes"));
  dom.btnAccessible.addEventListener("click", toggleAccessible);

  dom.btnQuickTheme.addEventListener("click", () => {
    prefs = savePrefs(toggleQuickDarkLight(prefs));
    syncPrefsUI();
    toast(prefs.isDark ? `Tema escuro: ${prefs.theme}` : `Tema claro: ${prefs.theme}`);
  });

  dom.btnTogglePreview.addEventListener("click", () => {
    const hidden = dom.settingsShell.classList.toggle("no-preview");
    dom.btnTogglePreview.classList.toggle("is-active", !hidden);
  });

  dom.btnModalClose.addEventListener("click", () => closeModal(true));
  dom.backdrop.addEventListener("click", () => { closeDrawer(); closePalette(); closeModal(true); });

  // Pesquisa inline com navegação ↑/↓/Enter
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
      if (state.selectedEntity) { state.selectedEntity = null; renderer.setSelected(null); updateCards(); }
      return;
    }

    if (!inInput && ev.key === "/") {
      ev.preventDefault(); dom.searchInput.focus(); dom.searchInput.select();
    } else if (!inInput && ev.key === "?") {
      ev.preventDefault(); openSettings("shortcuts");
    }
  });

  // Filtros de sobrevivência inteligentes (na Vista Geral mostra badges por edifício!)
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
          state.floorId = altFloorId;
          renderNavigation();
          renderCurrentView(true);
          toast(`Movido para ${state.campusData.floors[altFloorId].code} (${btn.textContent.trim()} disponível).`);
        } else {
          toast(`Sem "${btn.textContent.trim()}" neste edifício. Consulta a Vista Geral.`, { type: "warn" });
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
    else if (act === "overview") { if (state.viewMode === "overview") enterBuilding(state.buildingId, { animateFromOverview: true }); else showOverview(); }
    else if (act === "accessible") toggleAccessible();
    else if (act === "settings") openSettings("themes");
  });

  dom.btnIcs.addEventListener("click", () => dom.icsFileInput.click());
  dom.icsFileInput.addEventListener("change", async () => {
    const file = dom.icsFileInput.files?.[0];
    if (!file) return;
    try {
      const nextEv = parseNextClassFromIcs(await file.text());
      if (!nextEv) { toast("Nenhuma aula futura com sala encontrada no .ics.", { type: "warn" }); return; }
      const match = findEntityByExternalCode(state.searchIndex, nextEv.location);
      if (!match) { toast(`Próxima aula: "${nextEv.summary}" em "${nextEv.location}" (outro campus).`, { type: "warn" }); return; }
      selectEntity(match, true);
      state.destEntity = match;
      recomputeRoute();
      toast(`Próxima aula: ${nextEv.summary} → ${match.name}`);
    } catch {
      toast("Erro ao ler o ficheiro .ics.", { type: "error" });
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
    const f = findEntityByExternalCode(state.searchIndex, reqFrom);
    if (f) state.originEntity = f;
  }
  if (reqTo) {
    const t = findEntityByExternalCode(state.searchIndex, reqTo);
    if (t) { selectEntity(t, true); state.destEntity = t; }
  }
  if (state.originEntity && state.destEntity) recomputeRoute();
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
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

boot();
