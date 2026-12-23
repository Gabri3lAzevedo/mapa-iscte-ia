// js/main.js — Controlador v0.2: Sidebar/Carril, 9 Temas, Command Palette (Ctrl+K), FLIP & A*

import { findIndoorPath } from "./astar.js";
import { MapRenderer } from "./mapRenderer.js";
import { buildSearchIndex, findEntityByExternalCode, searchEntities } from "./search.js";
import { CampusStore, loadPrefs, parseNextClassFromIcs, savePrefs } from "./store.js";
import { applyThemeToDom, toggleQuickDarkLight } from "./theme.js";
import {
  initRailTooltips,
  openAppearanceModal,
  openShortcutsModal,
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
  viewMode: "floor", // "floor" | "overview"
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
};

const dom = {
  sidebar: document.getElementById("sidebar"),
  btnRailToggle: document.getElementById("btnRailToggle"),
  btnMobileMenu: document.getElementById("btnMobileMenu"),
  campusSwitch: document.getElementById("campusSwitch"),
  btnOpenPalette: document.getElementById("btnOpenPalette"),
  buildingNav: document.getElementById("buildingNav"),
  pinnedList: document.getElementById("pinnedList"),
  activeBuildingTitle: document.getElementById("activeBuildingTitle"),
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
  btnOverviewToggle: document.getElementById("btnOverviewToggle"),
  btnAccessible: document.getElementById("btnAccessible"),
  btnAppearance: document.getElementById("btnAppearance"),
  btnQuickTheme: document.getElementById("btnQuickTheme"),
  btnShortcuts: document.getElementById("btnShortcuts"),
  btnIcs: document.getElementById("btnIcs"),
  icsFileInput: document.getElementById("icsFileInput"),
  backdrop: document.getElementById("backdrop"),
  modalLayer: document.getElementById("modalLayer"),
  modalTitle: document.getElementById("modalTitle"),
  modalBody: document.getElementById("modalBody"),
  modalFooter: document.getElementById("modalFooter"),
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
  onSelectBuilding: (bid) => {
    enterBuilding(bid);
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
  dom.btnQuickTheme.setAttribute("data-tooltip", prefs.isDark ? "Mudar para claro" : "Mudar para escuro");
  dom.btnRailToggle.setAttribute("data-tooltip", prefs.sidebarCollapsed ? "Expandir barra lateral" : "Modo carril (70px)");
  dom.btnRailToggle.textContent = prefs.sidebarCollapsed ? "»" : "«";
}

function closeDrawer() {
  dom.sidebar.classList.remove("is-drawer-open");
  updateBackdrop();
}

function openDrawer() {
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
  }
  state.activeModalCleanup = null;
  dom.modalLayer.classList.remove("is-open");
  updateBackdrop();
}

function openAppearance() {
  closeDrawer();
  closePalette();
  const ctrl = openAppearanceModal(
    { title: dom.modalTitle, body: dom.modalBody, footer: dom.modalFooter },
    prefs,
    {
      onCommit: (nextDraft) => {
        prefs = savePrefs(nextDraft);
        syncPrefsUI();
        state.activeModalCleanup = null;
        closeModal(false);
        toast("Aparência atualizada.");
      },
      onCancel: () => closeModal(false),
    }
  );
  state.activeModalCleanup = ctrl.revert;
  dom.modalLayer.classList.add("is-open");
  updateBackdrop();
}

function openShortcuts() {
  closeDrawer();
  closePalette();
  state.activeModalCleanup = null;
  openShortcutsModal(
    { title: dom.modalTitle, body: dom.modalBody, footer: dom.modalFooter },
    () => closeModal(false)
  );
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
  // Quotas estritas por tipo (5 Salas, 4 POIs, 3 Edifícios, 3 Ações)
  const roomItems = matches
    .filter((m) => m.entityType === "room")
    .slice(0, 5)
    .map((m) => ({
      label: m.name,
      sub: `${m.buildingName} · ${m.floorCode}`,
      badge: m.code,
      run: () => selectEntity(m, true),
    }));

  const poiItems = matches
    .filter((m) => m.entityType === "poi")
    .slice(0, 4)
    .map((m) => ({
      label: m.name,
      sub: `${m.buildingName} · ${m.floorCode}`,
      badge: "POI",
      run: () => selectEntity(m, true),
    }));

  const qLow = q.toLowerCase();
  const bldgItems = (state.campusData?.buildings || [])
    .filter((b) => !qLow || `${b.name} ${b.shortName} ${(b.aliases || []).join(" ")}`.toLowerCase().includes(qLow))
    .slice(0, 3)
    .map((b) => ({
      label: b.name,
      sub: `${b.floorIds.length} pisos disponíveis`,
      badge: "Edifício",
      run: () => enterBuilding(b.id),
    }));

  const otherCampus = state.manifest?.campuses?.find((c) => c.id !== campusId);
  const allActions = [
    { label: "Abrir Aparência & 9 Temas", sub: "Temas AMOLED, Light, Vidro, Acentos e Densidade", badge: "Ação", run: openAppearance },
    { label: prefs.accessibleOnly ? "Desativar Modo Acessível" : "Ativar Modo Acessível (Sem Escadas)", sub: "Rotas apenas por elevadores e rampas", badge: "Ação", run: toggleAccessible },
    { label: "Vista Geral do Campus", sub: "Mapa interativo de todos os edifícios", badge: "Ação", run: showOverview },
    { label: "Importar Horário .ics (Próxima Aula)", sub: "Compatível com Deadliner e Fénix+", badge: "Ação", run: () => dom.icsFileInput.click() },
    ...(otherCampus ? [{ label: `Mudar para ${otherCampus.name}`, sub: otherCampus.address, badge: "Campus", run: () => switchCampus(otherCampus.id) }] : []),
  ];
  const actionItems = allActions
    .filter((a) => !qLow || `${a.label} ${a.sub}`.toLowerCase().includes(qLow))
    .slice(0, 3);

  const groups = [
    { title: "Salas & Auditórios", items: roomItems },
    { title: "POIs & Sobrevivência", items: poiItems },
    { title: "Edifícios", items: bldgItems },
    { title: "Ações Rápidas", items: actionItems },
  ];

  state.paletteItems = renderPaletteGroups(
    dom.paletteResults,
    groups,
    state.paletteIdx,
    (item) => {
      closePalette();
      item.run();
    },
    () => {
      closePalette();
      showOverview();
    }
  );
  if (state.paletteIdx >= state.paletteItems.length) {
    state.paletteIdx = Math.max(0, state.paletteItems.length - 1);
  }
}

/* ===== CAMPUS, EDIFÍCIOS, PISOS & FAVORITOS ===== */
async function switchCampus(campusId, { resetRoute = true } = {}) {
  const campusData = await store.loadCampus(campusId);
  state.campusData = campusData;
  state.searchIndex = buildSearchIndex(campusData);
  state.viewMode = "floor";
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
    switchCampus(id).catch((err) => toast(err.message, { type: "error" }));
  });

  renderNavigation();
  renderCurrentView(true);
  renderPins();
  updateCards();
  updateStats();
}

function showOverview() {
  state.viewMode = "overview";
  closeDrawer();
  renderNavigation();
  renderCurrentView(true);
}

function enterBuilding(bid) {
  const b = state.campusData.buildings.find((x) => x.id === bid);
  if (!b) return;
  state.viewMode = "floor";
  state.buildingId = bid;
  const matchingSeg = (state.route?.segments || []).find((s) => s.buildingId === bid);
  state.floorId = matchingSeg ? matchingSeg.floorId : b.floorIds[0];
  closeDrawer();
  renderNavigation();
  renderCurrentView(true);
  updateCards();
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
    enterBuilding
  );

  dom.btnOverviewToggle.classList.toggle("is-active", state.viewMode === "overview");

  if (state.viewMode === "overview") {
    dom.activeBuildingTitle.textContent = `Vista Geral — ${state.campusData.campus.shortName}`;
    dom.floorTabs.innerHTML = "";
    dom.floorTabs.hidden = true;
    dom.schematicBadge.hidden = true;
  } else {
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
  const nextMap = { ...(prefs.pinnedByCampus || {}), [cid]: ids };
  prefs = savePrefs({ pinnedByCampus: nextMap });
  renderPins();
  updateCards();
}

function renderPins() {
  const ids = getPinnedIds();
  const entities = ids.map((id) => state.searchIndex.find((e) => e.id === id)).filter(Boolean);
  renderPinnedList(dom.pinnedList, entities, {
    onOpen: (ent) => {
      closeDrawer();
      selectEntity(ent, true);
    },
    onRemove: (ent) => {
      const prev = getPinnedIds();
      setPinnedIds(prev.filter((id) => id !== ent.id));
      toast(`"${ent.name}" removido dos guardados.`, {
        type: "warn",
        undoLabel: "Desfazer",
        onUndo: () => setPinnedIds(prev),
      });
    },
    onReorder: (newOrder) => {
      setPinnedIds(newOrder);
    },
    onOpenSearch: openPalette,
  });
}

function selectEntity(entity, shouldFocus = true) {
  state.selectedEntity = entity;
  if (state.viewMode !== "floor" || entity.buildingId !== state.buildingId || entity.floorId !== state.floorId) {
    state.viewMode = "floor";
    state.buildingId = entity.buildingId;
    state.floorId = entity.floorId;
    renderNavigation();
    renderCurrentView(true);
  }
  renderer.setSelected(entity.id);
  if (shouldFocus && entity.center) {
    renderer.focusPoint(entity.center, 2.25);
  }
  updateCards();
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
          state.searchIndex.find((e) => e.type === "info" && e.buildingId === ent.buildingId) ||
          state.searchIndex.find((e) => e.type === "info") ||
          state.searchIndex[0];
        if (fallback && fallback.id !== ent.id) {
          state.originEntity = fallback;
          toast(`Origem automática: ${fallback.name}`, { type: "warn" });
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
          toast("Link direto copiado.");
        },
        () => toast("Não foi possível copiar automaticamente.", { type: "error" })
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
        type: "warn",
        undoLabel: "Desfazer",
        onUndo: () => {
          state.originEntity = prevOrigin;
          state.destEntity = prevDest;
          recomputeRoute();
        },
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

function bindEvents() {
  initRailTooltips(dom.railTooltip);

  dom.btnRailToggle.addEventListener("click", () => {
    prefs = savePrefs({ sidebarCollapsed: !prefs.sidebarCollapsed });
    syncPrefsUI();
  });

  dom.btnMobileMenu.addEventListener("click", openDrawer);
  dom.btnOpenPalette.addEventListener("click", openPalette);
  dom.btnAppearance.addEventListener("click", openAppearance);
  dom.btnShortcuts.addEventListener("click", openShortcuts);
  dom.btnAccessible.addEventListener("click", toggleAccessible);

  dom.btnQuickTheme.addEventListener("click", () => {
    prefs = savePrefs(toggleQuickDarkLight(prefs));
    syncPrefsUI();
    toast(prefs.isDark ? `Tema escuro: ${prefs.theme}` : `Tema claro: ${prefs.theme}`);
  });

  dom.btnModalClose.addEventListener("click", () => closeModal(true));
  dom.backdrop.addEventListener("click", () => {
    closeDrawer();
    closePalette();
    closeModal(true);
  });

  // Pesquisa inline
  dom.searchInput.addEventListener("input", () => {
    const val = dom.searchInput.value;
    dom.searchClear.hidden = !val;
    renderSearchResults(dom.searchResults, searchEntities(state.searchIndex, val, 12), (item) => {
      dom.searchResults.hidden = true;
      dom.searchInput.value = item.name;
      dom.searchClear.hidden = false;
      selectEntity(item, true);
    });
  });

  dom.searchInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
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
    if (!ev.target.closest(".search-box")) dom.searchResults.hidden = true;
  });

  // Command Palette teclado
  dom.paletteInput.addEventListener("input", () => {
    state.paletteIdx = 0;
    refreshPalette();
  });

  dom.paletteInput.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (state.paletteItems.length) {
        state.paletteIdx = (state.paletteIdx + 1) % state.paletteItems.length;
        refreshPalette();
      }
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      if (state.paletteItems.length) {
        state.paletteIdx = (state.paletteIdx - 1 + state.paletteItems.length) % state.paletteItems.length;
        refreshPalette();
      }
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const chosen = state.paletteItems[state.paletteIdx];
      if (chosen) {
        closePalette();
        chosen.run();
      }
    }
  });

  // Atalhos globais (ignorando event.repeat!)
  document.addEventListener("keydown", (ev) => {
    if (ev.repeat) return;
    const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      if (state.paletteOpen) closePalette();
      else openPalette();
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
      if (state.selectedEntity) {
        state.selectedEntity = null;
        renderer.setSelected(null);
        updateCards();
      }
      return;
    }

    if (!inInput && ev.key === "/") {
      ev.preventDefault();
      dom.searchInput.focus();
      dom.searchInput.select();
    } else if (!inInput && ev.key === "?") {
      ev.preventDefault();
      openShortcuts();
    }
  });

  // Filtros de sobrevivência
  dom.filterChips.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-filter]");
    if (!btn) return;
    const cat = btn.getAttribute("data-filter");
    state.activeFilter = state.activeFilter === cat ? null : cat;
    for (const c of dom.filterChips.querySelectorAll("[data-filter]")) {
      c.classList.toggle("is-active", c.getAttribute("data-filter") === state.activeFilter);
    }
    if (state.viewMode === "overview" && state.activeFilter) {
      enterBuilding(state.buildingId);
    }
    renderer.setFilter(state.activeFilter);
  });

  // Controlos do mapa
  dom.btnZoomIn.addEventListener("click", () => renderer.zoomBy(0.76));
  dom.btnZoomOut.addEventListener("click", () => renderer.zoomBy(1.3));
  dom.btnZoomReset.addEventListener("click", () => renderer.resetZoom());
  dom.btnOverviewToggle.addEventListener("click", () => {
    if (state.viewMode === "overview") enterBuilding(state.buildingId);
    else showOverview();
  });

  // Barra inferior mobile
  dom.mobileNav.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-mob]");
    if (!btn) return;
    const act = btn.getAttribute("data-mob");
    if (act === "drawer") openDrawer();
    else if (act === "palette") openPalette();
    else if (act === "overview") {
      if (state.viewMode === "overview") enterBuilding(state.buildingId);
      else showOverview();
    } else if (act === "accessible") toggleAccessible();
    else if (act === "appearance") openAppearance();
  });

  // Importação .ics
  dom.btnIcs.addEventListener("click", () => dom.icsFileInput.click());
  dom.icsFileInput.addEventListener("change", async () => {
    const file = dom.icsFileInput.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const nextEv = parseNextClassFromIcs(txt);
      if (!nextEv) {
        toast("Nenhuma aula futura com sala encontrada no .ics.", { type: "warn" });
        return;
      }
      const match = findEntityByExternalCode(state.searchIndex, nextEv.location);
      if (!match) {
        toast(`Próxima aula: "${nextEv.summary}" em "${nextEv.location}" (outro campus).`, { type: "warn" });
        return;
      }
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
