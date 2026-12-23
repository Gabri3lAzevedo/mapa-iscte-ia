// js/ui.js — Componentes de interface, cartões, filtros de sobrevivência e rota

import { formatDuration } from "./astar.js";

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

export function renderCampusSwitch(container, campuses, activeId, onChange) {
  container.innerHTML = "";
  for (const c of campuses) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `seg-btn${c.id === activeId ? " is-active" : ""}`;
    btn.textContent = c.shortName || c.name;
    btn.setAttribute("aria-pressed", String(c.id === activeId));
    btn.addEventListener("click", () => onChange(c.id));
    container.appendChild(btn);
  }
}

export function renderBuildingTabs(container, buildings, activeId, onChange) {
  container.innerHTML = "";
  for (const b of buildings) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pill-btn${b.id === activeId ? " is-active" : ""}`;
    btn.textContent = b.shortName || b.name;
    btn.addEventListener("click", () => onChange(b.id));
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
    badge.className = `type-badge type-${item.type}`;
    badge.textContent = TYPE_LABELS[item.type] || item.type;

    btn.append(main, badge);
    btn.addEventListener("click", () => onPick(item));
    container.appendChild(btn);
  }
  container.hidden = false;
}

export function renderDetailCard(cardEl, entity, { onSetOrigin, onSetDest, onCopyLink, onClose }) {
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

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn";
  closeBtn.setAttribute("aria-label", "Fechar detalhe");
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", onClose);

  header.append(titleWrap, closeBtn);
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
  btnFrom.textContent = "Definir Origem";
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
  title.innerHTML = "";

  const l1 = document.createElement("div");
  l1.className = "route-ep";
  l1.textContent = `Origem: ${origin ? `${origin.name} (${origin.floorCode})` : "Seleciona no mapa"}`;
  const l2 = document.createElement("div");
  l2.className = "route-ep";
  l2.textContent = `Destino: ${dest ? `${dest.name} (${dest.floorCode})` : "Seleciona no mapa"}`;
  title.append(l1, l2);

  const controls = document.createElement("div");
  controls.className = "route-head-btns";
  const swapBtn = document.createElement("button");
  swapBtn.type = "button";
  swapBtn.className = "icon-btn";
  swapBtn.title = "Inverter origem e destino";
  swapBtn.textContent = "⇅";
  swapBtn.addEventListener("click", onSwap);

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "icon-btn";
  clearBtn.title = "Limpar rota";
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

  // Métricas principais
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

  // Botões rápidos para alternar entre pisos envolvidos na rota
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

  // Passos da rota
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
