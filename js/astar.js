// js/astar.js — Motor de Routing A* Multi-Piso e Multi-Edifício (admissibilidade garantida)

/**
 * Executa A* entre um ou vários nós de origem e um ou vários nós de destino.
 * Correções G3 preservadas:
 * 1. Valida existência dos nós no início e trata origem === destino.
 * 2. Nunca usa constante vertical mágica > menor custo vertical real.
 * 3. Entre edifícios diferentes, usa minInterBuildingCost (sempre admissível).
 */
export function findIndoorPath(
  campusData,
  startIds,
  goalIds,
  { accessibleOnly = false } = {}
) {
  const graph = campusData?.graph;
  if (!graph || !graph.nodes || !Array.isArray(graph.edges)) return null;

  const nodes = graph.nodes;
  const starts = (Array.isArray(startIds) ? startIds : [startIds]).filter((id) => Boolean(nodes[id]));
  const goals = (Array.isArray(goalIds) ? goalIds : [goalIds]).filter((id) => Boolean(nodes[id]));

  if (starts.length === 0 || goals.length === 0) return null;

  const goalSet = new Set(goals);
  for (const s of starts) {
    if (goalSet.has(s)) {
      return buildRouteSummary(campusData, [s], [], 0, 0);
    }
  }

  const adj = new Map();
  for (const id of Object.keys(nodes)) adj.set(id, []);

  for (const e of graph.edges) {
    if (accessibleOnly && (!e.accessible || e.type === "stairs")) continue;
    const a = nodes[e.from];
    const b = nodes[e.to];
    if (!a || !b) continue;
    const dist = Number(e.distanceM) || 0;
    const pen = Number(e.penaltyM) || 0;
    const weight = Math.max(0.05, dist + pen);
    adj.get(e.from).push({ to: e.to, weight, edge: e });
    if (e.bidirectional !== false) {
      adj.get(e.to).push({ to: e.from, weight, edge: e });
    }
  }

  const meta = graph.meta || {};
  const minVert = accessibleOnly
    ? Number(meta.minVerticalCost?.accessible ?? 0)
    : Number(meta.minVerticalCost?.standard ?? 0);
  const minInter = Number(meta.minInterBuildingCost ?? 0);
  const floors = campusData.floors || {};

  // Heurística estritamente admissível h(id) <= h*(id)
  const h = (id) => {
    const a = nodes[id];
    let best = Infinity;
    for (const gid of goals) {
      const b = nodes[gid];
      let est = 0;
      if (a.floorId === b.floorId) {
        const mpu = Number(floors[a.floorId]?.metersPerUnit) || 0.08;
        est = Math.hypot(a.x - b.x, a.y - b.y) * mpu;
      } else if (a.buildingId === b.buildingId) {
        est = Math.abs((a.level ?? 0) - (b.level ?? 0)) * minVert;
      } else {
        est = minInter;
      }
      if (est < best) best = est;
    }
    return Number.isFinite(best) ? best : 0;
  };

  const openHeap = [];
  const pushHeap = (id, f) => {
    openHeap.push({ id, f });
    let i = openHeap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (openHeap[p].f <= openHeap[i].f) break;
      [openHeap[p], openHeap[i]] = [openHeap[i], openHeap[p]];
      i = p;
    }
  };
  const popHeap = () => {
    const top = openHeap[0];
    const last = openHeap.pop();
    if (openHeap.length > 0) {
      openHeap[0] = last;
      let i = 0;
      const n = openHeap.length;
      while (true) {
        let s = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && openHeap[l].f < openHeap[s].f) s = l;
        if (r < n && openHeap[r].f < openHeap[s].f) s = r;
        if (s === i) break;
        [openHeap[i], openHeap[s]] = [openHeap[s], openHeap[i]];
        i = s;
      }
    }
    return top;
  };

  const gScore = new Map();
  const cameFrom = new Map();
  const cameEdge = new Map();
  const closed = new Set();

  for (const s of starts) {
    gScore.set(s, 0);
    pushHeap(s, h(s));
  }

  let reachedGoal = null;
  while (openHeap.length > 0) {
    const { id: cur } = popHeap();
    if (closed.has(cur)) continue;
    if (goalSet.has(cur)) {
      reachedGoal = cur;
      break;
    }
    closed.add(cur);

    const curG = gScore.get(cur) ?? Infinity;
    for (const { to, weight, edge } of adj.get(cur) || []) {
      if (closed.has(to)) continue;
      const tentativeG = curG + weight;
      if (tentativeG < (gScore.get(to) ?? Infinity)) {
        cameFrom.set(to, cur);
        cameEdge.set(to, edge);
        gScore.set(to, tentativeG);
        pushHeap(to, tentativeG + h(to));
      }
    }
  }

  if (!reachedGoal) return null;

  const path = [reachedGoal];
  const usedEdges = [];
  let cur = reachedGoal;
  while (cameFrom.has(cur)) {
    usedEdges.unshift(cameEdge.get(cur));
    cur = cameFrom.get(cur);
    path.unshift(cur);
  }

  let totalDistanceM = 0;
  let totalCostEq = 0;
  for (const e of usedEdges) {
    totalDistanceM += Number(e.distanceM) || 0;
    totalCostEq += (Number(e.distanceM) || 0) + (Number(e.penaltyM) || 0);
  }

  return buildRouteSummary(campusData, path, usedEdges, totalDistanceM, totalCostEq);
}

/**
 * Encontra a entidade mais próxima de uma lista de candidatas usando A* multi-alvo ótimo.
 */
export function findNearestEntity(campusData, startIds, candidateEntities, options = {}) {
  if (!Array.isArray(candidateEntities) || candidateEntities.length === 0) return null;
  const nodeToEntity = new Map();
  const allGoalIds = [];
  for (const ent of candidateEntities) {
    for (const nid of ent.nodeIds || []) {
      if (!nodeToEntity.has(nid)) {
        nodeToEntity.set(nid, ent);
        allGoalIds.push(nid);
      }
    }
  }
  if (allGoalIds.length === 0) return null;
  const route = findIndoorPath(campusData, startIds, allGoalIds, options);
  if (!route) return null;
  const reachedNodeId = route.reachedGoalId;
  return { entity: nodeToEntity.get(reachedNodeId) || null, route };
}

function buildRouteSummary(campusData, path, usedEdges, totalDistanceM, totalCostEq) {
  const nodes = campusData.graph.nodes;
  const floors = campusData.floors || {};
  const buildingsById = new Map((campusData.buildings || []).map((b) => [b.id, b]));
  const speedMps = Number(campusData.campus?.walkingSpeedMps) || 1.2;

  const segments = [];
  let currentSeg = null;
  for (const nid of path) {
    const nd = nodes[nid];
    if (!currentSeg || currentSeg.floorId !== nd.floorId) {
      currentSeg = {
        buildingId: nd.buildingId,
        buildingName: buildingsById.get(nd.buildingId)?.shortName || nd.buildingId,
        floorId: nd.floorId,
        floorCode: floors[nd.floorId]?.code || nd.floorId,
        level: nd.level,
        nodeIds: [nid],
        points: [[nd.x, nd.y]],
      };
      segments.push(currentSeg);
    } else {
      currentSeg.nodeIds.push(nid);
      currentSeg.points.push([nd.x, nd.y]);
    }
  }

  const steps = [];
  let walkAccumM = 0;
  let lastFloorId = nodes[path[0]]?.floorId;
  let lastBuildingId = nodes[path[0]]?.buildingId;

  const flushWalk = (floorId, buildingId) => {
    if (walkAccumM >= 1.5) {
      const bName = buildingsById.get(buildingId)?.shortName || buildingId;
      const fCode = floors[floorId]?.code || floorId;
      steps.push({
        type: "walk",
        floorId,
        buildingId,
        distanceM: Math.round(walkAccumM),
        text: `Caminha ~${Math.round(walkAccumM)} m pelo corredor (${bName}, ${fCode}).`,
      });
    }
    walkAccumM = 0;
  };

  for (let i = 0; i < usedEdges.length; i++) {
    const e = usedEdges[i];
    const fromN = nodes[path[i]];
    const toN = nodes[path[i + 1]];
    if (e.type === "walk") {
      walkAccumM += Number(e.distanceM) || 0;
      lastFloorId = toN.floorId;
      lastBuildingId = toN.buildingId;
      continue;
    }

    flushWalk(fromN.floorId, fromN.buildingId);

    const bFrom = buildingsById.get(fromN.buildingId)?.shortName || fromN.buildingId;
    const bTo = buildingsById.get(toN.buildingId)?.shortName || toN.buildingId;
    const fFrom = floors[fromN.floorId]?.code || fromN.floorId;
    const fTo = floors[toN.floorId]?.code || toN.floorId;

    if (e.type === "stairs" || e.type === "elevator" || e.type === "ramp") {
      const dir = toN.level > fromN.level ? "Sobe" : "Desce";
      const mode = e.type === "elevator" ? "de elevador" : e.type === "ramp" ? "pela rampa" : "pelas escadas";
      const prev = steps[steps.length - 1];
      if (prev && prev.type === e.type && prev.buildingId === toN.buildingId && prev.dir === dir) {
        prev.toFloorId = toN.floorId;
        prev.toFloorCode = fTo;
        prev.distanceM += Math.round(Number(e.distanceM) || 0);
        prev.text = `${dir} ${mode} até ao ${fTo} (${bTo}).`;
      } else {
        steps.push({
          type: e.type,
          dir,
          floorId: fromN.floorId,
          toFloorId: toN.floorId,
          toFloorCode: fTo,
          buildingId: toN.buildingId,
          distanceM: Math.round(Number(e.distanceM) || 0),
          text: `${dir} ${mode} do ${fFrom} para o ${fTo} (${bTo}).`,
        });
      }
    } else if (e.type === "bridge" || e.type === "outdoor_link") {
      const modeLabel = e.type === "bridge" ? "Atravessa o passadiço" : "Segue pelo exterior";
      steps.push({
        type: e.type,
        floorId: fromN.floorId,
        toFloorId: toN.floorId,
        buildingId: toN.buildingId,
        distanceM: Math.round(Number(e.distanceM) || 0),
        text: `${modeLabel} de ${bFrom} (${fFrom}) para ${bTo} (${fTo}) (~${Math.round(e.distanceM)} m).`,
      });
    }
    lastFloorId = toN.floorId;
    lastBuildingId = toN.buildingId;
  }
  flushWalk(lastFloorId, lastBuildingId);

  if (steps.length === 0) {
    steps.push({
      type: "arrive",
      floorId: lastFloorId,
      buildingId: lastBuildingId,
      distanceM: 0,
      text: "Já te encontras no ponto de destino.",
    });
  }

  const estimatedSec = Math.max(0, Math.round(totalCostEq / speedMps));
  const floorChanges = steps.filter((s) => s.type === "stairs" || s.type === "elevator" || s.type === "ramp").length;
  const buildingChanges = steps.filter((s) => s.type === "bridge" || s.type === "outdoor_link").length;

  return {
    path,
    reachedGoalId: path[path.length - 1],
    edges: usedEdges,
    segments,
    steps,
    distanceM: Math.round(totalDistanceM),
    costEq: Math.round(totalCostEq),
    estimatedSec,
    floorChanges,
    buildingChanges,
  };
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "< 10 s";
  if (seconds < 60) return `${seconds} s`;
  const min = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem < 10 ? `${min} min` : `${min} min ${rem} s`;
}
