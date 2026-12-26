// js/ui.js — UI v0.9: Planeador não-destrutivo, pointerdown autocomplete, ícones SVG por passo, Info/Emergência & AI Center

import { formatDuration } from "./astar.js";
import { searchEntities } from "./search.js";
import { ACCENTS, THEMES, applyThemeToDom, enrichThemePrefs, getThemeMeta } from "./theme.js";

const TYPE_LABELS = {
  classroom: "Sala de Aula", auditorium: "Auditório", lab: "Laboratório",
  library: "Biblioteca", food: "Refeições / Bar", service: "Serviços",
  office: "Gabinete / Núcleo", study: "Zona de Estudo", wc: "Casa de Banho",
  microwave: "Micro-ondas", printer: "Impressão / Reprografia",
  power_outlets: "Tomadas", quiet_study: "Estudo Silencioso",
  group_study: "Estudo em Grupo", atm: "Multibanco", info: "Receção / Info",
};

const ICON_BUILDING = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M9 21v-3h6v3"/></svg>`;
const ICON_CAMPUS = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`;
const ICON_PIN_EMPTY = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`;

const STEP_ICONS = {
  walk: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4.5" r="2"/><path d="M9 20l2.5-5.5L9 11l3-3 4 2.5m-4 4 4.5 5.5"/></svg>`,
  stairs: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18h4v-4h4v-4h4V6h4"/></svg>`,
  elevator: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9.5 10.5L12 7.5l2.5 3M9.5 13.5L12 16.5l2.5-3"/></svg>`,
  ramp: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"><path d="M4 18h16L4 10v8Z"/></svg>`,
  bridge: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M3 15h18M6 15v-4a6 6 0 0 1 12 0v4"/></svg>`,
  outdoor_link: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18L18 6M10 6h8v8"/></svg>`,
  arrive: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`,
};

/* ===== TOASTS DEDUPLICADOS (MÁX 2 VISÍVEIS) ===== */
export function showToast(
  stackEl,
  message,
  { type = "success", dedupeKey = null, undoLabel = null, onUndo = null, actionLabel = null, onAction = null, duration = 3200 } = {}
) {
  if (dedupeKey) {
    const existing = stackEl.querySelector(`[data-toast-key="${dedupeKey}"]`);
    if (existing) existing.remove();
  }
  while (stackEl.children.length >= 2) {
    stackEl.firstElementChild.remove();
  }

  const item = document.createElement("div");
  item.className = `toast-item is-${type}`;
  if (dedupeKey) item.setAttribute("data-toast-key", dedupeKey);

  const icon = document.createElement("span");
  icon.className = "toast-icon";
  icon.textContent = type === "error" ? "✕" : type === "warn" ? "!" : "✓";

  const msg = document.createElement("span");
  msg.className = "toast-msg";
  msg.textContent = message;

  item.append(icon, msg);

  const ctaLbl = undoLabel || actionLabel;
  const ctaFn = onUndo || onAction;
  if (ctaLbl && typeof ctaFn === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-undo";
    btn.textContent = ctaLbl;
    btn.addEventListener("click", () => {
      ctaFn();
      item.remove();
    });
    item.appendChild(btn);
    duration = Math.max(duration, 5200);
  }

  stackEl.appendChild(item);
  setTimeout(() => {
    if (!item.isConnected) return;
    item.classList.add("is-leaving");
    setTimeout(() => item.remove(), 180);
  }, duration);
}

export function initRailTooltips(tooltipEl) {
  let activeEl = null;

  const show = (target) => {
    if (document.documentElement.dataset.sidebar !== "rail") return;
    if (window.innerWidth < 900) return;
    const text = target?.getAttribute("data-tooltip");
    if (!text) return;
    activeEl = target;
    tooltipEl.textContent = text;
    const r = target.getBoundingClientRect();
    const top = Math.max(8, Math.min(window.innerHeight - 36, Math.round(r.top + r.height / 2 - 14)));
    tooltipEl.style.left = `${Math.round(r.right + 12)}px`;
    tooltipEl.style.top = `${top}px`;
    tooltipEl.classList.add("is-visible");
  };

  const hide = () => { activeEl = null; tooltipEl.classList.remove("is-visible"); };

  document.addEventListener("pointerenter", (ev) => {
    const t = ev.target?.closest?.("[data-tooltip]");
    if (t) show(t);
  }, true);
  document.addEventListener("pointerleave", (ev) => { if (activeEl && ev.target === activeEl) hide(); }, true);
  document.addEventListener("focusin", (ev) => {
    const t = ev.target?.closest?.("[data-tooltip]");
    if (t) show(t);
  });
  document.addEventListener("focusout", hide);
  window.addEventListener("scroll", hide, true);
}

export function renderCampusSwitch(container, campuses, activeId, onChange) {
  container.innerHTML = "";
  for (const c of campuses) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `seg-btn${c.id === activeId ? " is-active" : ""}`;
    btn.textContent = c.shortName || c.name;
    btn.setAttribute("data-tooltip", c.name);
    btn.setAttribute("aria-pressed", String(c.id === activeId));
    btn.addEventListener("click", () => onChange(c.id));
    container.appendChild(btn);
  }
}

export function renderBuildingNav(container, campusData, activeBuildingId, isOverview, onSelectOverview, onSelectBuilding) {
  container.innerHTML = "";

  const ovBtn = document.createElement("button");
  ovBtn.type = "button";
  ovBtn.className = `nav-item${isOverview ? " is-active" : ""}`;
  ovBtn.setAttribute("data-tooltip", `Vista Geral — ${campusData.campus.shortName}`);
  ovBtn.innerHTML = `<span class="nav-item-icon">${ICON_CAMPUS}</span><span class="nav-item-label">Vista Geral</span><span class="nav-badge">${campusData.buildings.length}</span>`;
  ovBtn.addEventListener("click", onSelectOverview);
  container.appendChild(ovBtn);

  for (const b of campusData.buildings || []) {
    const btn = document.createElement("button");
    btn.type = "button";
    const active = !isOverview && b.id === activeBuildingId;
    btn.className = `nav-item${active ? " is-active" : ""}`;
    btn.setAttribute("data-tooltip", `${b.name} (${b.floorIds.length} ${b.floorIds.length === 1 ? "piso" : "pisos"})`);

    const icon = document.createElement("span");
    icon.className = "nav-item-icon";
    icon.innerHTML = ICON_BUILDING;

    const label = document.createElement("span");
    label.className = "nav-item-label";
    label.textContent = b.shortName || b.name;

    const badge = document.createElement("span");
    badge.className = "nav-badge";
    badge.textContent = String(b.floorIds.length);

    btn.append(icon, label, badge);
    btn.addEventListener("click", () => onSelectBuilding(b.id));
    container.appendChild(btn);
  }
}

export function renderFloorTabs(container, floors, floorIds, activeId, routeFloorIds, onChange) {
  container.innerHTML = "";
  for (const fid of floorIds) {
    const f = floors[fid];
    if (!f) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    const inRoute = routeFloorIds?.has(fid);
    btn.className = `floor-btn${fid === activeId ? " is-active" : ""}${inRoute ? " has-route" : ""}`;
    btn.textContent = f.code;
    btn.addEventListener("click", () => onChange(fid));
    container.appendChild(btn);
  }
}

export function renderPinnedList(container, pinnedEntities, { onOpen, onRemove, onReorder, onOpenSearch }) {
  container.innerHTML = "";

  if (!pinnedEntities.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = `${ICON_PIN_EMPTY}<span>Sem salas guardadas neste campus.</span>`;
    const cta = document.createElement("button");
    cta.type = "button";
    cta.className = "btn-secondary";
    cta.textContent = "Procurar sala";
    cta.addEventListener("click", onOpenSearch);
    empty.appendChild(cta);
    container.appendChild(empty);
    return;
  }

  for (const ent of pinnedEntities) {
    const row = document.createElement("div");
    row.className = "pinned-item";
    row.dataset.pinId = ent.id;

    const grip = document.createElement("span");
    grip.className = "drag-grip";
    grip.title = "Arrasta para reordenar";
    grip.textContent = "⋮⋮";

    const go = document.createElement("button");
    go.type = "button";
    go.className = "pinned-go";
    const st = document.createElement("strong");
    st.textContent = ent.name;
    const sub = document.createElement("span");
    sub.textContent = `${ent.buildingName} · ${ent.floorCode}`;
    go.append(st, sub);
    go.addEventListener("click", () => onOpen(ent));

    const del = document.createElement("button");
    del.type = "button";
    del.className = "inline-confirm-btn";
    del.textContent = "✕";
    del.title = "Remover dos guardados";
    let armedTimer = null;
    del.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (del.classList.contains("is-armed")) {
        clearTimeout(armedTimer);
        onRemove(ent);
      } else {
        del.classList.add("is-armed");
        del.textContent = "?";
        del.title = "Clica novamente para confirmar";
        armedTimer = setTimeout(() => {
          del.classList.remove("is-armed");
          del.textContent = "✕";
          del.title = "Remover dos guardados";
        }, 2500);
      }
    });

    row.append(grip, go, del);
    attachFlipDrag(row, container, onReorder);
    container.appendChild(row);
  }
}

function attachFlipDrag(row, container, onReorder) {
  const grip = row.querySelector(".drag-grip");
  if (!grip) return;

  grip.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    ev.preventDefault();
    grip.setPointerCapture(ev.pointerId);
    row.classList.add("is-dragging");

    const onMove = (me) => {
      const siblings = Array.from(container.querySelectorAll(".pinned-item:not(.is-dragging)"));
      const beforeRects = new Map(siblings.map((el) => [el, el.getBoundingClientRect().top]));

      let target = null;
      for (const s of siblings) {
        const box = s.getBoundingClientRect();
        if (me.clientY < box.top + box.height / 2) { target = s; break; }
      }
      if (target) container.insertBefore(row, target);
      else container.appendChild(row);

      if (document.documentElement.dataset.motion !== "reduced") {
        for (const s of siblings) {
          const dy = beforeRects.get(s) - s.getBoundingClientRect().top;
          if (Math.abs(dy) > 1) {
            s.style.transition = "none";
            s.style.transform = `translateY(${dy}px)`;
            requestAnimationFrame(() => {
              s.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
              s.style.transform = "";
            });
          }
        }
      }
    };

    const onUp = () => {
      row.classList.remove("is-dragging");
      grip.removeEventListener("pointermove", onMove);
      grip.removeEventListener("pointerup", onUp);
      grip.removeEventListener("pointercancel", onUp);
      const newOrder = Array.from(container.querySelectorAll(".pinned-item")).map((el) => el.dataset.pinId);
      onReorder(newOrder);
    };

    grip.addEventListener("pointermove", onMove);
    grip.addEventListener("pointerup", onUp);
    grip.addEventListener("pointercancel", onUp);
  });
}

export function renderSearchResults(container, results, onPick, highlightIndex = -1, { usePointerDown = false } = {}) {
  container.innerHTML = "";
  if (!results.length) { container.hidden = true; return; }
  let activeBtn = null;
  results.forEach((item, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isHl = idx === highlightIndex;
    btn.className = `search-item${isHl ? " is-highlighted" : ""}`;
    if (isHl) activeBtn = btn;

    const main = document.createElement("div");
    main.className = "search-item-main";
    const title = document.createElement("strong");
    title.textContent = item.name;
    const meta = document.createElement("span");
    meta.className = "search-item-meta";
    meta.textContent = `${item.buildingName} · ${item.floorCode}`;
    main.append(title, meta);

    const badge = document.createElement("span");
    badge.className = "type-badge";
    badge.textContent = TYPE_LABELS[item.type] || item.type;

    btn.append(main, badge);
    if (usePointerDown) {
      btn.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        onPick(item);
      });
    } else {
      btn.addEventListener("click", () => onPick(item));
    }
    container.appendChild(btn);
  });
  container.hidden = false;
  if (activeBtn) activeBtn.scrollIntoView({ block: "nearest" });
}

export function renderDetailCard(cardEl, entity, { isPinned, onTogglePin, onSetOrigin, onSetDest, onNearest, onCopyLink, onClose }) {
  if (!entity) { cardEl.hidden = true; return; }
  cardEl.hidden = false;
  cardEl.innerHTML = "";

  const header = document.createElement("div");
  header.className = "card-head";

  const titleWrap = document.createElement("div");
  const h = document.createElement("h3");
  h.textContent = entity.name;
  const sub = document.createElement("p");
  sub.className = "card-sub";
  sub.textContent = `${entity.buildingName} · ${entity.floorCode} · ${TYPE_LABELS[entity.type] || entity.type}`;
  titleWrap.append(h, sub);

  const headBtns = document.createElement("div");
  headBtns.className = "route-head-btns";

  const pinBtn = document.createElement("button");
  pinBtn.type = "button";
  pinBtn.className = `icon-btn is-square${isPinned ? " is-active" : ""}`;
  pinBtn.title = isPinned ? "Remover dos guardados" : "Guardar sala";
  pinBtn.textContent = isPinned ? "★" : "☆";
  pinBtn.addEventListener("click", () => onTogglePin(entity));

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn is-square";
  closeBtn.setAttribute("aria-label", "Fechar detalhe");
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", onClose);

  headBtns.append(pinBtn, closeBtn);
  header.append(titleWrap, headBtns);
  cardEl.appendChild(header);

  const pills = [];
  const capParts = [];
  if (entity.capacity) capParts.push(`${entity.capacity} lugares`);
  if (entity.areaM2) capParts.push(`${entity.areaM2.toFixed(1).replace(".", ",")} m²`);
  if (capParts.length) pills.push({ text: capParts.join(" · "), cls: "meta-pill is-numeric" });
  if (entity.hours) pills.push({ text: entity.hours, cls: "meta-pill" });
  if (entity.verified === false) pills.push({ text: "A validar no local", cls: "meta-pill is-unverified" });
  else if (entity.entityType === "poi") pills.push({ text: "Verificado", cls: "meta-pill is-verified" });
  for (const t of entity.tags || []) pills.push({ text: TYPE_LABELS[t] || t, cls: "mini-tag" });

  if (pills.length) {
    const tagsEl = document.createElement("div");
    tagsEl.className = "tag-row";
    for (const p of pills) {
      const sp = document.createElement("span");
      sp.className = p.cls;
      sp.textContent = p.text;
      tagsEl.appendChild(sp);
    }
    cardEl.appendChild(tagsEl);
  }

  if (entity.notes) {
    const notes = document.createElement("p");
    notes.className = "card-notes";
    notes.textContent = entity.notes;
    cardEl.appendChild(notes);
  }

  const actions = document.createElement("div");
  actions.className = "card-actions";

  const btnFrom = document.createElement("button");
  btnFrom.type = "button";
  btnFrom.className = "btn-secondary";
  btnFrom.textContent = "Origem";
  btnFrom.addEventListener("click", () => onSetOrigin(entity));

  const btnTo = document.createElement("button");
  btnTo.type = "button";
  btnTo.className = "btn-primary";
  btnTo.textContent = "Ir para aqui";
  btnTo.addEventListener("click", () => onSetDest(entity));

  const btnLink = document.createElement("button");
  btnLink.type = "button";
  btnLink.className = "btn-ghost";
  btnLink.textContent = "Link";
  btnLink.addEventListener("click", () => onCopyLink(entity, btnLink));

  actions.append(btnFrom, btnTo, btnLink);
  cardEl.appendChild(actions);

  const nearRow = document.createElement("div");
  nearRow.className = "nearest-row";
  for (const [cat, lbl] of [["wc", "WC +próximo"], ["microwave", "Micro-ondas"], ["food", "Bar / Cantina"]]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "nearest-btn";
    b.textContent = lbl;
    b.addEventListener("click", () => onNearest(entity, cat, lbl));
    nearRow.appendChild(b);
  }
  cardEl.appendChild(nearRow);
}

/* ===== PLANEADOR DE ROTAS NÃO-DESTRUTIVO (preserva foco + pointerdown) ===== */
const plannerStateMap = new WeakMap();

export function renderRoutePanel(
  panelEl,
  { isOpen, origin, dest, route, accessibleOnly, activeFloorId, searchIndex, quickEntities = [], onPickOrigin, onPickDest, onNearest, onJumpFloor, onSwap, onClear }
) {
  if (!isOpen && !origin && !dest) {
    panelEl.hidden = true;
    return;
  }
  panelEl.hidden = false;
  panelEl.classList.add("planner-card");

  let ps = plannerStateMap.get(panelEl);
  if (!ps) {
    panelEl.innerHTML = "";
    const head = document.createElement("div");
    head.className = "route-head";
    head.innerHTML = `<div><strong style="font-size:var(--fs-sm)">Planeador de Rotas A*</strong></div>`;

    const controls = document.createElement("div");
    controls.className = "route-head-btns";

    const swapBtn = document.createElement("button");
    swapBtn.type = "button";
    swapBtn.className = "icon-btn is-square";
    swapBtn.title = "Inverter origem e destino";
    swapBtn.textContent = "⇅";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "icon-btn is-square";
    clearBtn.title = "Fechar / limpar rota";
    clearBtn.textContent = "✕";

    controls.append(swapBtn, clearBtn);
    head.append(controls);
    panelEl.appendChild(head);

    const buildAutocomplete = (dotCls, placeholder) => {
      const row = document.createElement("div");
      row.className = "planner-row";
      const dot = document.createElement("i");
      dot.className = `ep-dot ${dotCls}`;
      const inp = document.createElement("input");
      inp.type = "search";
      inp.autocomplete = "off";
      inp.placeholder = placeholder;
      const drop = document.createElement("div");
      drop.className = "planner-suggest";
      drop.hidden = true;

      let hl = 0;
      let list = [];
      let handler = () => {};
      let getIndex = () => [];
      let getQuick = () => [];

      const pick = (ent) => {
        drop.hidden = true;
        inp.blur();
        handler(ent);
      };

      const updateDrop = () => {
        const q = inp.value.trim();
        list = q ? searchEntities(getIndex(), q, 7) : getQuick().slice(0, 6);
        hl = 0;
        renderSearchResults(drop, list, pick, hl, { usePointerDown: true });
      };

      inp.addEventListener("focus", () => {
        if (inp.value) inp.select();
        updateDrop();
      });
      inp.addEventListener("input", updateDrop);
      inp.addEventListener("keydown", (ev) => {
        if (!list.length) return;
        if (ev.key === "ArrowDown") { ev.preventDefault(); hl = (hl + 1) % list.length; renderSearchResults(drop, list, pick, hl, { usePointerDown: true }); }
        else if (ev.key === "ArrowUp") { ev.preventDefault(); hl = (hl - 1 + list.length) % list.length; renderSearchResults(drop, list, pick, hl, { usePointerDown: true }); }
        else if (ev.key === "Enter") { ev.preventDefault(); if (list[hl]) pick(list[hl]); }
        else if (ev.key === "Escape") { drop.hidden = true; }
      });
      inp.addEventListener("blur", () => { drop.hidden = true; });

      row.append(dot, inp, drop);
      return {
        row,
        inp,
        drop,
        bind(onPickFn, idx, quick) {
          handler = onPickFn;
          getIndex = () => idx;
          getQuick = () => quick;
        },
      };
    };

    const fromBox = buildAutocomplete("is-from", "Origem (ex.: Receção, 2E03)...");
    const toBox = buildAutocomplete("is-to", "Destino (ex.: Biblioteca, M1.01)...");
    const summaryHost = document.createElement("div");
    summaryHost.className = "route-summary-host";

    panelEl.append(fromBox.row, toBox.row, summaryHost);
    ps = { fromBox, toBox, swapBtn, clearBtn, summaryHost, onSwapFn: () => {}, onClearFn: () => {} };
    swapBtn.addEventListener("click", () => ps.onSwapFn());
    clearBtn.addEventListener("click", () => ps.onClearFn());
    plannerStateMap.set(panelEl, ps);
  }

  ps.onSwapFn = onSwap;
  ps.onClearFn = onClear;
  ps.fromBox.bind(onPickOrigin, searchIndex, quickEntities);
  ps.toBox.bind(onPickDest, searchIndex, quickEntities);

  const fmtVal = (ent) => (ent ? `${ent.name} (${ent.floorCode})` : "");
  if (document.activeElement !== ps.fromBox.inp) ps.fromBox.inp.value = fmtVal(origin);
  if (document.activeElement !== ps.toBox.inp) ps.toBox.inp.value = fmtVal(dest);

  const host = ps.summaryHost;
  host.innerHTML = "";

  if (!dest) {
    const nearRow = document.createElement("div");
    nearRow.className = "nearest-row";
    for (const [cat, lbl] of [["wc", "WC mais próximo"], ["microwave", "Micro-ondas"], ["food", "Cantina / Bar"], ["quiet_study", "Estudo"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "nearest-btn";
      b.textContent = lbl;
      b.addEventListener("click", () => onNearest(origin, cat, lbl));
      nearRow.appendChild(b);
    }
    host.appendChild(nearRow);
  }

  if (origin && dest && !route) {
    const err = document.createElement("p");
    err.className = "route-error";
    err.textContent = accessibleOnly
      ? "Sem trajeto acessível disponível entre estes dois pontos."
      : "Não foi possível calcular trajeto entre estes pontos.";
    host.appendChild(err);
    return;
  }
  if (!route) return;

  const metrics = document.createElement("div");
  metrics.className = "route-metrics";
  const m1 = document.createElement("span");
  m1.className = "metric-pill";
  m1.textContent = formatDuration(route.estimatedSec);
  const m2 = document.createElement("span");
  m2.className = "metric-pill";
  m2.textContent = `${route.distanceM} m`;
  metrics.append(m1, m2);
  if (route.totalLevelsDelta > 0) {
    const mf = document.createElement("span");
    mf.className = "metric-pill";
    mf.textContent = `${route.totalLevelsDelta} ${route.totalLevelsDelta === 1 ? "andar" : "andares"}`;
    metrics.appendChild(mf);
  }
  if (accessibleOnly) {
    const m3 = document.createElement("span");
    m3.className = "metric-pill is-accent";
    m3.textContent = "Sem escadas";
    metrics.appendChild(m3);
  }
  host.appendChild(metrics);

  if (route.segments.length > 1) {
    const segBar = document.createElement("div");
    segBar.className = "route-segments";
    route.segments.forEach((seg, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `seg-chip${seg.floorId === activeFloorId ? " is-active" : ""}`;
      btn.textContent = `${idx + 1}. ${seg.buildingName} · ${seg.floorCode}`;
      btn.addEventListener("click", () => onJumpFloor(seg.buildingId, seg.floorId));
      segBar.appendChild(btn);
    });
    host.appendChild(segBar);
  }

  const list = document.createElement("ol");
  list.className = "route-steps-list";
  for (const step of route.steps) {
    const li = document.createElement("li");
    li.className = "route-step-row";
    const ico = document.createElement("span");
    ico.className = `route-step-ico is-${step.type}`;
    ico.innerHTML = STEP_ICONS[step.type] || STEP_ICONS.walk;

    const body = document.createElement("div");
    body.className = "route-step-body";
    const txt = document.createElement("span");
    txt.textContent = step.text;
    body.appendChild(txt);
    if (step.durationSec >= 3) {
      const meta = document.createElement("span");
      meta.className = "route-step-meta";
      meta.textContent = `~${formatDuration(step.durationSec)}${step.distanceM > 0 ? ` · ${step.distanceM} m` : ""}`;
      body.appendChild(meta);
    }

    li.append(ico, body);
    li.addEventListener("click", () => onJumpFloor(step.buildingId, step.toFloorId || step.floorId));
    list.appendChild(li);
  }
  host.appendChild(list);
}

export function renderPaletteGroups(container, groups, highlightIndex, onExecute, onEmptyCta) {
  container.innerHTML = "";
  const flat = [];
  let activeBtn = null;
  for (const g of groups) {
    if (!g.items.length) continue;
    const sec = document.createElement("div");
    const title = document.createElement("div");
    title.className = "palette-group-title";
    title.textContent = `${g.title} (${g.items.length})`;
    sec.appendChild(title);

    for (const item of g.items) {
      const idx = flat.length;
      flat.push(item);
      const btn = document.createElement("button");
      btn.type = "button";
      const isHl = idx === highlightIndex;
      btn.className = `palette-item${isHl ? " is-highlighted" : ""}`;
      if (isHl) activeBtn = btn;

      const left = document.createElement("div");
      left.className = "search-item-main";
      const st = document.createElement("strong");
      st.textContent = item.label;
      const meta = document.createElement("span");
      meta.className = "search-item-meta";
      meta.textContent = item.sub || "";
      left.append(st, meta);

      const badge = document.createElement("span");
      badge.className = "type-badge";
      badge.textContent = item.badge || g.title;

      btn.append(left, badge);
      btn.addEventListener("click", () => onExecute(item));
      sec.appendChild(btn);
    }
    container.appendChild(sec);
  }

  if (activeBtn) activeBtn.scrollIntoView({ block: "nearest" });

  if (flat.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = `<strong>Sem resultados</strong><span>Experimenta códigos como "2E03", "B400", "Silva Leal", "WC", "M1.01" ou "Contentor".</span>`;
    const cta = document.createElement("button");
    cta.type = "button";
    cta.className = "btn-secondary";
    cta.textContent = "Ver Vista Geral do Campus";
    cta.addEventListener("click", onEmptyCta);
    empty.appendChild(cta);
    container.appendChild(empty);
  }
  return flat;
}

/* ===== MODAL DE DEFINIÇÕES ESTILO AI CENTER (3 COLUNAS + LIVE PREVIEW + INFO/EMERGÊNCIA) ===== */
export function openSettingsModal(els, currentPrefs, { initialTab = "themes", campusData = null, onCommit, onCancel, onImportIcs }) {
  let activeTab = initialTab;
  let themeDraft = enrichThemePrefs({ ...currentPrefs });

  const TABS = [
    { id: "themes",    label: "Temas & Cores",          section: "Interface" },
    { id: "layout",    label: "Aparência & Mapa",       section: "Interface" },
    { id: "nav",       label: "Acessibilidade & .ics",  section: "Navegação" },
    { id: "info",      label: "Transportes & Emergência", section: "Campus" },
    { id: "shortcuts", label: "Atalhos",                section: "Sistema" },
  ];

  const updatePreview = () => {
    const meta = getThemeMeta(themeDraft.theme);
    els.preview.innerHTML = `
      <div class="pref-group-title">Live Preview</div>
      <div class="preview-card">
        <div class="pref-group-title">Controlos & Barra</div>
        <div class="preview-tags">
          <span class="chip-btn is-active">Piso 1</span>
          <span class="chip-btn">Piso 2</span>
          <span class="mini-tag">A* Local</span>
        </div>
      </div>
      <div class="preview-card">
        <div class="pref-group-title">Pré-Visualização do Mapa</div>
        <div class="preview-map-box">
          <div class="preview-room">
            <span>Sala 2E03</span>
            <span style="font-size:0.68rem;opacity:0.8">Edifício 1 · Piso 2</span>
          </div>
        </div>
        <div class="preview-tags">
          <span class="type-badge">${meta.name}</span>
          <span class="type-badge">${themeDraft.density}</span>
          <span class="type-badge">${themeDraft.radius}</span>
          <span class="type-badge">${themeDraft.glass ? "Vidro" : "Plano"}</span>
        </div>
      </div>
    `;
  };

  const render = () => {
    els.nav.innerHTML = `<div class="settings-nav-title">Definições</div>`;
    let lastSec = null;
    for (const t of TABS) {
      if (t.section !== lastSec) {
        lastSec = t.section;
        const secLbl = document.createElement("div");
        secLbl.className = "section-label";
        secLbl.style.marginTop = "6px";
        secLbl.textContent = t.section;
        els.nav.appendChild(secLbl);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `settings-tab${activeTab === t.id ? " is-active" : ""}`;
      btn.innerHTML = `<span>${t.label}</span>${activeTab === t.id ? "<span>→</span>" : ""}`;
      btn.addEventListener("click", () => { activeTab = t.id; render(); });
      els.nav.appendChild(btn);
    }

    const curTabObj = TABS.find((t) => t.id === activeTab) || TABS[0];
    els.title.textContent = curTabObj.label;
    els.body.innerHTML = "";

    if (activeTab === "themes") {
      const grpT = document.createElement("div");
      grpT.className = "pref-group";
      grpT.innerHTML = `<div class="pref-group-title">Tema Visual (9 Opções)</div>`;
      const grid = document.createElement("div");
      grid.className = "theme-grid";

      for (const t of THEMES) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = `theme-swatch-card${themeDraft.theme === t.id ? " is-active" : ""}`;
        card.innerHTML = `
          <div class="theme-wireframe" style="background:${t.swatches[0]}">
            <div class="wf-top">
              <span class="wf-bar" style="background:${t.swatches[2]}"></span>
              <span class="wf-dot" style="background:${themeDraft.accentHex}"></span>
            </div>
            <div class="wf-cols">
              <div class="wf-box" style="background:${t.swatches[1]}"></div>
              <div class="wf-box" style="background:${t.swatches[1]}"></div>
            </div>
          </div>
          <div class="theme-meta">
            <strong>${t.name}</strong>
            <span>${t.desc}</span>
          </div>
        `;
        card.addEventListener("click", () => {
          themeDraft = applyThemeToDom({ ...themeDraft, theme: t.id });
          render();
        });
        grid.appendChild(card);
      }
      grpT.appendChild(grid);
      els.body.appendChild(grpT);

      const grpA = document.createElement("div");
      grpA.className = "pref-group";
      grpA.innerHTML = `<div class="pref-group-title">Cor de Destaque (Contraste WCAG Automático)</div>`;
      const row = document.createElement("div");
      row.className = "accent-row";

      for (const a of ACCENTS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `accent-pill${themeDraft.accentId === a.id ? " is-active" : ""}`;
        b.innerHTML = `<i class="accent-pill-dot" style="background:${a.hex}"></i><span>${a.name}</span>`;
        b.addEventListener("click", () => {
          themeDraft = applyThemeToDom({ ...themeDraft, accentId: a.id, accentHex: a.hex });
          render();
        });
        row.appendChild(b);
      }

      const customLbl = document.createElement("label");
      customLbl.className = `accent-custom-label${themeDraft.accentId === "custom" ? " is-active" : ""}`;
      customLbl.innerHTML = `<input type="color" value="${themeDraft.accentHex}" /><span>Livre ${themeDraft.accentHex.toUpperCase()}</span>`;
      customLbl.querySelector("input").addEventListener("input", (ev) => {
        themeDraft = applyThemeToDom({ ...themeDraft, accentId: "custom", accentHex: ev.target.value });
        customLbl.querySelector("span").textContent = `Livre ${ev.target.value.toUpperCase()}`;
        for (const d of els.body.querySelectorAll(".wf-dot")) d.style.background = ev.target.value;
        updatePreview();
      });
      row.appendChild(customLbl);
      grpA.appendChild(row);
      els.body.appendChild(grpA);
    } else if (activeTab === "layout") {
      const makePills = (title, key, options) => {
        const g = document.createElement("div");
        g.className = "pref-group";
        g.innerHTML = `<div class="pref-group-title">${title}</div>`;
        const r = document.createElement("div");
        r.className = "option-pills";
        for (const [val, lbl] of options) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `chip-btn${themeDraft[key] === val ? " is-active" : ""}`;
          b.textContent = lbl;
          b.addEventListener("click", () => {
            themeDraft = applyThemeToDom({ ...themeDraft, [key]: val });
            render();
          });
          r.appendChild(b);
        }
        g.appendChild(r);
        els.body.appendChild(g);
      };

      makePills("Tipografia", "font", [["sans", "Inter (Sans)"], ["serif", "Serif"], ["mono", "Monospace"]]);
      makePills("Raios de Canto", "radius", [["sharp", "Reto (Sharp)"], ["normal", "Normal"], ["round", "Suave (Round)"]]);
      makePills("Densidade Visual", "density", [["comfortable", "Confortável"], ["compact", "Compacta"], ["ultra", "Ultra"]]);

      const makeToggle = (label, checked, onChange) => {
        const row = document.createElement("label");
        row.className = "toggle-row";
        row.innerHTML = `<span>${label}</span><input type="checkbox" ${checked ? "checked" : ""} />`;
        row.querySelector("input").addEventListener("change", (ev) => {
          onChange(ev.target.checked);
          updatePreview();
        });
        els.body.appendChild(row);
      };

      makeToggle("Cartões em Modo Vidro / Blur (glass-cards)", Boolean(themeDraft.glass), (v) => {
        themeDraft = applyThemeToDom({ ...themeDraft, glass: v });
      });
      makeToggle("Reduzir animações (manual)", themeDraft.motion === "reduced", (v) => {
        themeDraft = applyThemeToDom({ ...themeDraft, motion: v ? "reduced" : "auto" });
      });
      makeToggle("Iniciar barra lateral em modo carril (70px)", Boolean(themeDraft.sidebarCollapsed), (v) => {
        themeDraft = applyThemeToDom({ ...themeDraft, sidebarCollapsed: v });
      });
    } else if (activeTab === "nav") {
      const rowAcc = document.createElement("label");
      rowAcc.className = "toggle-row";
      rowAcc.innerHTML = `<span>Modo Acessível por omissão (evita escadas, só elevadores/rampas)</span><input type="checkbox" ${themeDraft.accessibleOnly ? "checked" : ""} />`;
      rowAcc.querySelector("input").addEventListener("change", (ev) => {
        themeDraft.accessibleOnly = ev.target.checked;
      });
      els.body.appendChild(rowAcc);

      const icsCard = document.createElement("div");
      icsCard.className = "preview-card";
      icsCard.innerHTML = `
        <div class="pref-group-title">Integração Horário (.ics — Deadliner / Fénix+)</div>
        <p class="card-sub" style="margin:0">Importa o teu calendário ".ics" (incluindo aulas semanais recorrentes) para traçar automaticamente a rota para a próxima aula.</p>
      `;
      const btnIcs = document.createElement("button");
      btnIcs.type = "button";
      btnIcs.className = "btn-secondary";
      btnIcs.style.alignSelf = "flex-start";
      btnIcs.textContent = "Carregar ficheiro .ics";
      btnIcs.addEventListener("click", () => onImportIcs());
      icsCard.appendChild(btnIcs);
      els.body.appendChild(icsCard);
    } else if (activeTab === "info") {
      const em = campusData?.emergency;
      const tr = campusData?.transit;

      if (em) {
        const emBox = document.createElement("div");
        emBox.className = "emergency-banner";
        emBox.innerHTML = `
          <strong style="color:var(--danger);font-size:var(--fs-sm)">Emergência & Segurança — ${campusData.campus.shortName}</strong>
          <span>${em.note || ""}</span>
          <div class="emergency-nums">
            <span class="meta-pill">Interno: ${em.internal}</span>
            <span class="meta-pill">Europeu: ${em.external}</span>
          </div>
          ${em.itSupport ? `<span style="color:var(--text-muted)">Apoio Técnico / SIIC: ${em.itSupport}</span>` : ""}
        `;
        els.body.appendChild(emBox);

        if (em.meetingPoints?.length) {
          const mpGrp = document.createElement("div");
          mpGrp.className = "pref-group";
          mpGrp.innerHTML = `<div class="pref-group-title">Pontos de Encontro</div>`;
          const mpList = document.createElement("div");
          mpList.className = "info-list";
          for (const mp of em.meetingPoints) {
            const it = document.createElement("div");
            it.className = "info-item";
            const sp = document.createElement("span");
            sp.textContent = mp;
            it.appendChild(sp);
            mpList.appendChild(it);
          }
          mpGrp.appendChild(mpList);
          els.body.appendChild(mpGrp);
        }
      }

      if (tr) {
        const trGrp = document.createElement("div");
        trGrp.className = "pref-group";
        trGrp.innerHTML = `<div class="pref-group-title">Como Chegar & Estacionamento</div><p class="card-sub" style="margin:0">${tr.summary || ""}</p>`;
        const list = document.createElement("div");
        list.className = "info-list";
        for (const item of tr.items || []) {
          const row = document.createElement("div");
          row.className = "info-item";
          const st = document.createElement("strong");
          st.textContent = item.title;
          const sp = document.createElement("span");
          sp.textContent = item.detail;
          row.append(st, sp);
          list.appendChild(row);
        }
        trGrp.appendChild(list);
        els.body.appendChild(trGrp);
      }

      if (!em && !tr) {
        const empty = document.createElement("p");
        empty.className = "card-sub";
        empty.textContent = "Sem informações adicionais para este campus.";
        els.body.appendChild(empty);
      }
    } else if (activeTab === "shortcuts") {
      els.body.innerHTML = `
        <div class="toggle-row"><span>Command Palette (pesquisa global + comandos)</span><span class="kbd">Ctrl + K</span></div>
        <div class="toggle-row"><span>Pesquisa rápida no mapa</span><span class="kbd">/</span></div>
        <div class="toggle-row"><span>Abrir Planeador de Rotas (De → Para)</span><span class="kbd">R</span></div>
        <div class="toggle-row"><span>Alternar Vista Geral do Campus</span><span class="kbd">G</span></div>
        <div class="toggle-row"><span>Descer / Subir piso no edifício</span><span class="kbd">[ / ]</span></div>
        <div class="toggle-row"><span>Zoom + / Zoom − / Repor enquadramento</span><span class="kbd">+ / − / 0</span></div>
        <div class="toggle-row"><span>Alternar tema escuro / claro</span><span class="kbd">Alt + T</span></div>
        <div class="toggle-row"><span>Fechar janela / limpar seleção</span><span class="kbd">Esc</span></div>
        <div class="toggle-row"><span>Abrir ajuda de atalhos</span><span class="kbd">?</span></div>
      `;
    }

    els.foot.innerHTML = "";
    const btnReset = document.createElement("button");
    btnReset.type = "button";
    btnReset.className = "btn-ghost";
    btnReset.style.marginRight = "auto";
    btnReset.textContent = "Repor Meia-Noite";
    btnReset.addEventListener("click", () => {
      themeDraft = applyThemeToDom({
        ...themeDraft,
        theme: "amoled", accentId: "blue", accentHex: "#3b82f6",
        font: "sans", radius: "normal", density: "comfortable", glass: true, motion: "auto",
      });
      render();
    });

    const btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.className = "btn-secondary";
    btnCancel.textContent = "Cancelar";
    btnCancel.addEventListener("click", () => {
      applyThemeToDom(currentPrefs);
      onCancel();
    });

    const btnApply = document.createElement("button");
    btnApply.type = "button";
    btnApply.className = "btn-primary";
    btnApply.style.flex = "0 0 auto";
    btnApply.textContent = "Aplicar";
    btnApply.addEventListener("click", () => onCommit(themeDraft));

    els.foot.append(btnReset, btnCancel, btnApply);
    updatePreview();
  };

  render();
  return { revert: () => applyThemeToDom(currentPrefs) };
}
