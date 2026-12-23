// js/ui.js — Sidebar/Carril, Tooltips Flutuantes, Modais, Command Palette (Quotas), FLIP Drag & Toasts

import { formatDuration } from "./astar.js";
import { ACCENTS, THEMES, applyThemeToDom, enrichThemePrefs } from "./theme.js";

const TYPE_LABELS = {
  classroom: "Sala de Aula",
  auditorium: "Auditório",
  lab: "Laboratório",
  library: "Biblioteca",
  food: "Refeições / Bar",
  service: "Serviços",
  office: "Gabinete / Núcleo",
  study: "Zona de Estudo",
  wc: "Casa de Banho",
  microwave: "Micro-ondas",
  printer: "Impressão / Reprografia",
  power_outlets: "Tomadas",
  quiet_study: "Estudo Silencioso",
  group_study: "Estudo em Grupo",
  atm: "Multibanco",
  info: "Receção / Info",
};

const ICON_BUILDING = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M9 21v-3h6v3"/></svg>`;
const ICON_CAMPUS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`;
const ICON_PIN_EMPTY = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`;

/* ===== TOASTS COM ÍCONES E AÇÃO DESFAZER ===== */
export function showToast(stackEl, message, { type = "success", undoLabel = null, onUndo = null, duration = 3200 } = {}) {
  const item = document.createElement("div");
  item.className = `toast-item is-${type}`;

  const icon = document.createElement("span");
  icon.className = "toast-icon";
  icon.textContent = type === "error" ? "✕" : type === "warn" ? "!" : "✓";

  const msg = document.createElement("span");
  msg.className = "toast-msg";
  msg.textContent = message;

  item.append(icon, msg);

  if (undoLabel && typeof onUndo === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-undo";
    btn.textContent = undoLabel;
    btn.addEventListener("click", () => {
      onUndo();
      item.remove();
    });
    item.appendChild(btn);
    duration = Math.max(duration, 4800);
  }

  stackEl.appendChild(item);
  setTimeout(() => {
    item.style.opacity = "0";
    item.style.transform = "translateY(-6px)";
    setTimeout(() => item.remove(), 220);
  }, duration);
}

/* ===== TOOLTIP FLUTUANTE DO CARRIL (IMUNE A OVERFLOW) ===== */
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
    tooltipEl.style.left = `${Math.round(r.right + 10)}px`;
    tooltipEl.style.top = `${Math.round(r.top + r.height / 2 - 14)}px`;
    tooltipEl.classList.add("is-visible");
  };

  const hide = () => {
    activeEl = null;
    tooltipEl.classList.remove("is-visible");
  };

  document.addEventListener("pointerenter", (ev) => {
    const t = ev.target?.closest?.("[data-tooltip]");
    if (t) show(t);
  }, true);

  document.addEventListener("pointerleave", (ev) => {
    if (activeEl && ev.target === activeEl) hide();
  }, true);

  document.addEventListener("focusin", (ev) => {
    const t = ev.target?.closest?.("[data-tooltip]");
    if (t) show(t);
  });

  document.addEventListener("focusout", hide);
  window.addEventListener("scroll", hide, true);
}

/* ===== RENDERIZAÇÃO DE NAVEGAÇÃO ===== */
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

  // Item Vista Geral do Campus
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
    btn.setAttribute("data-tooltip", `${b.name} (${b.floorIds.length} pisos)`);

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

/* ===== LOCAIS GUARDADOS (POINTER EVENTS + FLIP DRAG + CONFIRMAÇÃO INLINE 2 CLIQUES) ===== */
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

    // Confirmação inline em 2 cliques ("✕" -> "?", 2.5s)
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
        if (me.clientY < box.top + box.height / 2) {
          target = s;
          break;
        }
      }
      if (target) container.insertBefore(row, target);
      else container.appendChild(row);

      // FLIP: calcular delta e animar via GPU transform
      if (document.documentElement.dataset.motion !== "reduced") {
        for (const s of siblings) {
          const oldTop = beforeRects.get(s);
          const newTop = s.getBoundingClientRect().top;
          const dy = oldTop - newTop;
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

/* ===== PESQUISA DROPDOWN ===== */
export function renderSearchResults(container, results, onPick) {
  container.innerHTML = "";
  if (!results.length) {
    container.hidden = true;
    return;
  }
  for (const item of results) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "search-item";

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
    btn.addEventListener("click", () => onPick(item));
    container.appendChild(btn);
  }
  container.hidden = false;
}

/* ===== CARTÃO DE DETALHE & PAINEL DE ROTA ===== */
export function renderDetailCard(cardEl, entity, { isPinned, onTogglePin, onSetOrigin, onSetDest, onCopyLink, onClose }) {
  if (!entity) {
    cardEl.hidden = true;
    return;
  }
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
  pinBtn.title = isPinned ? "Remover dos guardados" : "Guardar sala nos favoritos";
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

  if (entity.tags?.length) {
    const tagsEl = document.createElement("div");
    tagsEl.className = "tag-row";
    for (const t of entity.tags) {
      const sp = document.createElement("span");
      sp.className = "mini-tag";
      sp.textContent = TYPE_LABELS[t] || t;
      tagsEl.appendChild(sp);
    }
    cardEl.appendChild(tagsEl);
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
}

export function renderRoutePanel(panelEl, { origin, dest, route, accessibleOnly, activeFloorId, onJumpFloor, onSwap, onClear }) {
  if (!origin && !dest) {
    panelEl.hidden = true;
    return;
  }
  panelEl.hidden = false;
  panelEl.innerHTML = "";

  const head = document.createElement("div");
  head.className = "route-head";
  const title = document.createElement("div");
  title.className = "route-endpoints";

  const l1 = document.createElement("div");
  l1.className = "route-ep";
  l1.innerHTML = `<i class="ep-dot is-from"></i><span></span>`;
  l1.querySelector("span").textContent = origin ? `${origin.name} (${origin.floorCode})` : "Seleciona origem";

  const l2 = document.createElement("div");
  l2.className = "route-ep";
  l2.innerHTML = `<i class="ep-dot is-to"></i><span></span>`;
  l2.querySelector("span").textContent = dest ? `${dest.name} (${dest.floorCode})` : "Seleciona destino";

  title.append(l1, l2);

  const controls = document.createElement("div");
  controls.className = "route-head-btns";
  const swapBtn = document.createElement("button");
  swapBtn.type = "button";
  swapBtn.className = "icon-btn is-square";
  swapBtn.title = "Inverter origem e destino";
  swapBtn.textContent = "⇅";
  swapBtn.addEventListener("click", onSwap);

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "icon-btn is-square";
  clearBtn.title = "Limpar rota (com Desfazer)";
  clearBtn.textContent = "✕";
  clearBtn.addEventListener("click", onClear);
  controls.append(swapBtn, clearBtn);

  head.append(title, controls);
  panelEl.appendChild(head);

  if (origin && dest && !route) {
    const err = document.createElement("p");
    err.className = "route-error";
    err.textContent = accessibleOnly
      ? "Sem trajeto acessível disponível entre estes dois pontos."
      : "Não foi possível calcular trajeto entre estes pontos.";
    panelEl.appendChild(err);
    return;
  }
  if (!route) return;

  const metrics = document.createElement("div");
  metrics.className = "route-metrics";
  const m1 = document.createElement("span");
  m1.className = "metric-pill";
  m1.textContent = `⏱ ${formatDuration(route.estimatedSec)}`;
  const m2 = document.createElement("span");
  m2.className = "metric-pill";
  m2.textContent = `📏 ${route.distanceM} m`;
  metrics.append(m1, m2);
  if (accessibleOnly) {
    const m3 = document.createElement("span");
    m3.className = "metric-pill is-accent";
    m3.textContent = "♿ Sem escadas";
    metrics.appendChild(m3);
  }
  panelEl.appendChild(metrics);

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
    panelEl.appendChild(segBar);
  }

  const ol = document.createElement("ol");
  ol.className = "route-steps";
  for (const step of route.steps) {
    const li = document.createElement("li");
    li.textContent = step.text;
    li.addEventListener("click", () => onJumpFloor(step.buildingId, step.toFloorId || step.floorId));
    ol.appendChild(li);
  }
  panelEl.appendChild(ol);
}

/* ===== COMMAND PALETTE (Ctrl+K) COM QUOTAS POR TIPO ===== */
export function renderPaletteGroups(container, groups, highlightIndex, onExecute, onEmptyCta) {
  container.innerHTML = "";
  const flat = [];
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
      btn.className = `palette-item${idx === highlightIndex ? " is-highlighted" : ""}`;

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

  if (flat.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = `<strong>Sem resultados para esta pesquisa</strong><span>Experimenta códigos como "2E03", "B400", "Silva Leal", "WC" ou "M1.04".</span>`;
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

/* ===== MODAL UNIFICADO: ESTÚDIO DE APARÊNCIA (RASCUNHO REVERSÍVEL themeDraft) ===== */
export function openAppearanceModal(modalEls, currentPrefs, { onCommit, onCancel }) {
  let themeDraft = enrichThemePrefs({ ...currentPrefs });

  const renderBody = () => {
    modalEls.title.textContent = "Aparência & Design System";
    modalEls.body.innerHTML = "";
    modalEls.footer.innerHTML = "";

    // 1) 9 Temas (6 escuros + 3 claros anti-brilho)
    const gThemes = document.createElement("div");
    gThemes.className = "pref-group";
    gThemes.innerHTML = `<div class="pref-group-title">9 Temas (6 Escuros · 3 Claros Anti-Brilho)</div>`;
    const grid = document.createElement("div");
    grid.className = "theme-grid";

    for (const t of THEMES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `theme-swatch-card${themeDraft.theme === t.id ? " is-active" : ""}`;
      btn.style.background = t.swatches[0];
      btn.style.color = t.swatches[2];
      btn.innerHTML = `
        <span class="swatch-dots">
          <i class="swatch-dot" style="background:${t.swatches[1]}"></i>
          <i class="swatch-dot" style="background:${themeDraft.accentHex}"></i>
        </span>
        <span class="swatch-name">${t.name}</span>
      `;
      btn.addEventListener("click", () => {
        themeDraft = applyThemeToDom({ ...themeDraft, theme: t.id });
        renderBody();
      });
      grid.appendChild(btn);
    }
    gThemes.appendChild(grid);
    modalEls.body.appendChild(gThemes);

    // 2) 6 Acentos + Cor Livre (custom)
    const gAcc = document.createElement("div");
    gAcc.className = "pref-group";
    gAcc.innerHTML = `<div class="pref-group-title">Cor de Acento (contraste WCAG automático)</div>`;
    const accRow = document.createElement("div");
    accRow.className = "accent-row";

    for (const a of ACCENTS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `accent-btn${themeDraft.accentId === a.id ? " is-active" : ""}`;
      b.style.background = a.hex;
      b.title = a.name;
      b.addEventListener("click", () => {
        themeDraft = applyThemeToDom({ ...themeDraft, accentId: a.id, accentHex: a.hex });
        renderBody();
      });
      accRow.appendChild(b);
    }

    const customLbl = document.createElement("label");
    customLbl.className = "accent-custom-label";
    customLbl.innerHTML = `<input type="color" value="${themeDraft.accentHex}" /><span>Cor livre</span>`;
    customLbl.querySelector("input").addEventListener("input", (ev) => {
      themeDraft = applyThemeToDom({ ...themeDraft, accentId: "custom", accentHex: ev.target.value });
    });
    accRow.appendChild(customLbl);
    gAcc.appendChild(accRow);
    modalEls.body.appendChild(gAcc);

    // 3) Tipografia, Raios & Densidade
    const makePills = (title, key, options) => {
      const grp = document.createElement("div");
      grp.className = "pref-group";
      grp.innerHTML = `<div class="pref-group-title">${title}</div>`;
      const row = document.createElement("div");
      row.className = "option-pills";
      for (const [val, lbl] of options) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `chip-btn${themeDraft[key] === val ? " is-active" : ""}`;
        b.textContent = lbl;
        b.addEventListener("click", () => {
          themeDraft = applyThemeToDom({ ...themeDraft, [key]: val });
          renderBody();
        });
        row.appendChild(b);
      }
      grp.appendChild(row);
      modalEls.body.appendChild(grp);
    };

    makePills("Tipografia", "font", [["sans", "Inter (Sans)"], ["serif", "Serif"], ["mono", "Mono"]]);
    makePills("Raios de Canto", "radius", [["sharp", "Sharp"], ["normal", "Normal"], ["round", "Round"]]);
    makePills("Densidade Visual", "density", [["comfortable", "Confortável"], ["compact", "Compacta"], ["ultra", "Ultra"]]);

    // 4) Vidro/Blur & Animações Reduzidas
    const makeToggle = (label, checked, onChange) => {
      const row = document.createElement("label");
      row.className = "toggle-row";
      row.innerHTML = `<span>${label}</span><input type="checkbox" ${checked ? "checked" : ""} />`;
      row.querySelector("input").addEventListener("change", (ev) => onChange(ev.target.checked));
      modalEls.body.appendChild(row);
    };

    makeToggle("Modo Vidro / Blur nos cartões flutuantes", Boolean(themeDraft.glass), (v) => {
      themeDraft = applyThemeToDom({ ...themeDraft, glass: v });
    });
    makeToggle("Reduzir animações (manual)", themeDraft.motion === "reduced", (v) => {
      themeDraft = applyThemeToDom({ ...themeDraft, motion: v ? "reduced" : "auto" });
    });

    // Footer reversível (Cancelar reverte themeDraft; Aplicar grava)
    const btnReset = document.createElement("button");
    btnReset.type = "button";
    btnReset.className = "btn-ghost";
    btnReset.style.marginRight = "auto";
    btnReset.textContent = "Repor AMOLED";
    btnReset.addEventListener("click", () => {
      themeDraft = applyThemeToDom({
        ...themeDraft,
        theme: "amoled", accentId: "blue", accentHex: "#2563eb",
        font: "sans", radius: "normal", density: "comfortable", glass: true, motion: "auto",
      });
      renderBody();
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

    modalEls.footer.append(btnReset, btnCancel, btnApply);
  };

  renderBody();
  return {
    revert: () => applyThemeToDom(currentPrefs),
  };
}

export function openShortcutsModal(modalEls, onClose) {
  modalEls.title.textContent = "Atalhos de Teclado";
  modalEls.body.innerHTML = `
    <div class="toggle-row"><span>Abrir Command Palette</span><span class="kbd">Ctrl + K</span></div>
    <div class="toggle-row"><span>Pesquisa rápida no mapa</span><span class="kbd">/</span></div>
    <div class="toggle-row"><span>Fechar painel / limpar seleção</span><span class="kbd">Esc</span></div>
    <div class="toggle-row"><span>Alternar tema escuro / claro</span><span class="kbd">Alt + T</span></div>
    <div class="toggle-row"><span>Abrir esta janela de atalhos</span><span class="kbd">?</span></div>
  `;
  modalEls.footer.innerHTML = "";
  const ok = document.createElement("button");
  ok.type = "button";
  ok.className = "btn-primary";
  ok.style.flex = "0 0 auto";
  ok.textContent = "Fechar";
  ok.addEventListener("click", onClose);
  modalEls.footer.appendChild(ok);
}
