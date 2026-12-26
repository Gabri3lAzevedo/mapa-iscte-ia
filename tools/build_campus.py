#!/usr/bin/env python3
"""Compilador determinístico e auditor geométrico/A* (.raw.json -> data/campuses/<campus>.json).

Etapas:
1. Valida campus.meta.json e todos os *.raw.json do campus.
2. Interseta segmentos de corredores e gera nós de junção.
3. Projeta ortogonalmente todas as portas, POIs e conectores sobre o corredor mais próximo
   (dividindo o segmento automaticamente) e grava doorNodeIds / nodeId no output.
4. Gera arestas verticais (por shaftId) e ligações inter-edifício (por linkId).
5. Calcula minVerticalCost (standard e accessible) e minInterBuildingCost para A*
   e executa auditoria de admissibilidade (h <= h*) por Dijkstra real a partir de portais.
6. Executa auditoria BFS de conectividade global (standard + acessível).
7. Audita contenção no outline, sobreposição entre polígonos de salas, duplicação de códigos,
   snaps longos (> 5 m) e contagem de entidades verificadas.
8. Copia metadados ricos (overview, transportes, emergência, features arquiteturais)
   e gera dataHash determinístico por campus para invalidação fiável da PWA/SW.
"""

from __future__ import annotations
import argparse
import collections
import datetime as dt
import hashlib
import heapq
import json
import math
import os
import pathlib
import sys
import tempfile
import time
from typing import Any

SNAP_RADIUS_UNITS = 95.0
FAR_SNAP_WARN_M = 5.0
OUTLINE_TOL_UNITS = 3.0
MERGE_EPS_UNITS = 1.5


def atomic_write_text(path: pathlib.Path, content: str) -> str:
    content = content.replace("\r\n", "\n").replace("\r", "\n")
    if not content.endswith("\n"):
        content += "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    existed = path.exists()
    if existed:
        old = path.read_text(encoding="utf-8")
        if old == content:
            return "inalterado"
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp_", dir=str(path.parent))
    tmp_path = pathlib.Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        for attempt in range(3):
            try:
                os.replace(tmp_path, path)
                break
            except PermissionError:
                if attempt == 2:
                    raise
                time.sleep(0.15 * (attempt + 1))
        return "atualizado" if existed else "criado"
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def polygon_centroid(poly: list[list[float]]) -> list[float]:
    if not poly:
        return [0.0, 0.0]
    n = len(poly)
    area2 = 0.0
    cx = 0.0
    cy = 0.0
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        cross = x1 * y2 - x2 * y1
        area2 += cross
        cx += (x1 + x2) * cross
        cy += (y1 + y2) * cross
    if abs(area2) > 1e-6:
        return [round(cx / (3.0 * area2), 1), round(cy / (3.0 * area2), 1)]
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    return [round(sum(xs) / n, 1), round(sum(ys) / n, 1)]


def polygon_bbox(poly: list[list[float]]) -> tuple[float, float, float, float]:
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    return (min(xs), min(ys), max(xs), max(ys))


def point_to_segment_dist(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx = bx - ax
    dy = by - ay
    l2 = dx * dx + dy * dy
    if l2 < 1e-9:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def point_in_or_near_poly(px: float, py: float, poly: list[list[float]], tol: float = OUTLINE_TOL_UNITS) -> bool:
    if not poly:
        return True
    n = len(poly)
    inside = False
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if point_to_segment_dist(px, py, x1, y1, x2, y2) <= tol:
            return True
        if ((y1 > py) != (y2 > py)) and (px < (x2 - x1) * (py - y1) / (y2 - y1 + 1e-12) + x1):
            inside = not inside
    return inside


def _sat_axes(poly: list[list[float]]) -> list[tuple[float, float]]:
    axes = []
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        nx, ny = -(y2 - y1), (x2 - x1)
        length = math.hypot(nx, ny)
        if length > 1e-9:
            axes.append((nx / length, ny / length))
    return axes


def _poly_proj(poly: list[list[float]], ax: float, ay: float) -> tuple[float, float]:
    vals = [p[0] * ax + p[1] * ay for p in poly]
    return (min(vals), max(vals))


def _poly_is_convex(poly: list[list[float]]) -> bool:
    n = len(poly)
    if n < 3:
        return False
    sign = 0
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        x3, y3 = poly[(i + 2) % n]
        cross = (x2 - x1) * (y3 - y2) - (y2 - y1) * (x3 - x2)
        if abs(cross) > 1e-6:
            s = 1 if cross > 0 else -1
            if sign == 0:
                sign = s
            elif sign != s:
                return False
    return True


def _seg_proper_cross(a, b, c, d) -> bool:
    def orient(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    o1 = orient(a, b, c)
    o2 = orient(a, b, d)
    o3 = orient(c, d, a)
    o4 = orient(c, d, b)
    return (o1 * o2 < -1e-4) and (o3 * o4 < -1e-4)


def polygons_overlap(p1: list[list[float]], p2: list[list[float]], margin: float = 1.0) -> bool:
    b1 = polygon_bbox(p1)
    b2 = polygon_bbox(p2)
    if b1[2] - margin <= b2[0] or b2[2] - margin <= b1[0] or b1[3] - margin <= b2[1] or b2[3] - margin <= b1[1]:
        return False
    if _poly_is_convex(p1) and _poly_is_convex(p2):
        for ax, ay in _sat_axes(p1) + _sat_axes(p2):
            lo1, hi1 = _poly_proj(p1, ax, ay)
            lo2, hi2 = _poly_proj(p2, ax, ay)
            if hi1 - margin <= lo2 or hi2 - margin <= lo1:
                return False
        return True
    # Fallback para polígonos côncavos: cruzamento próprio de arestas ou centroide/vértice interior
    for i in range(len(p1)):
        a, b = p1[i], p1[(i + 1) % len(p1)]
        for j in range(len(p2)):
            c, d = p2[j], p2[(j + 1) % len(p2)]
            if _seg_proper_cross(a, b, c, d):
                return True
    c1 = polygon_centroid(p1)
    c2 = polygon_centroid(p2)
    return point_in_or_near_poly(c1[0], c1[1], p2, tol=-margin) or point_in_or_near_poly(c2[0], c2[1], p1, tol=-margin)


def seg_intersection(p1, p2, p3, p4):
    x1, y1 = p1
    x2, y2 = p2
    x3, y3 = p3
    x4, y4 = p4
    denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    if abs(denom) < 1e-9:
        return None
    t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom
    u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom
    if -1e-6 <= t <= 1.0 + 1e-6 and -1e-6 <= u <= 1.0 + 1e-6:
        ix = x1 + t * (x2 - x1)
        iy = y1 + t * (y2 - y1)
        return (ix, iy)
    return None


def project_point_to_segment(px, py, ax, ay, bx, by):
    dx = bx - ax
    dy = by - ay
    l2 = dx * dx + dy * dy
    if l2 < 1e-9:
        return (ax, ay, 0.0, math.hypot(px - ax, py - ay))
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
    qx = ax + t * dx
    qy = ay + t * dy
    return (qx, qy, t, math.hypot(px - qx, py - qy))


def point_key(x: float, y: float) -> tuple[int, int]:
    return (int(round(x / MERGE_EPS_UNITS)), int(round(y / MERGE_EPS_UNITS)))


def _dijkstra(start: str, adj: dict[str, list[tuple[str, float]]]) -> dict[str, float]:
    dist = {start: 0.0}
    pq = [(0.0, start)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist[u] + 1e-9:
            continue
        for v, w in adj.get(u, []):
            nd = d + w
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                heapq.heappush(pq, (nd, v))
    return dist


def audit_admissibility(
    nodes: dict[str, dict[str, Any]],
    edges: list[dict[str, Any]],
    floors_out: dict[str, Any],
    min_vert: float,
    min_inter: float,
    accessible_only: bool,
) -> tuple[int, float, float]:
    """Audita h(u, v) <= d*(u, v) via Dijkstra real em todos os nós de transição/porta amostrados.
    Devolve (n_violacoes, safe_min_vert, safe_min_inter).
    """
    adj: dict[str, list[tuple[str, float]]] = collections.defaultdict(list)
    for e in edges:
        if accessible_only and (not e["accessible"] or e["type"] == "stairs"):
            continue
        w = max(0.05, float(e["distanceM"]) + float(e["penaltyM"]))
        adj[e["from"]].append((e["to"], w))
        if e.get("bidirectional", True):
            adj[e["to"]].append((e["from"], w))

    # Portais/conectores + 2 portas por piso para cobrir atalhos inter-edifício e entre pisos
    probe_ids: list[str] = []
    seen_floor_doors: dict[str, int] = collections.defaultdict(int)
    for nid, nd in nodes.items():
        if nd["kind"] in ("stairs", "elevator", "ramp", "bridge", "outdoor_link"):
            probe_ids.append(nid)
        elif nd["kind"] == "door" and seen_floor_doors[nd["floorId"]] < 2:
            probe_ids.append(nid)
            seen_floor_doors[nd["floorId"]] += 1

    safe_vert = min_vert
    safe_inter = min_inter
    violations = 0

    for u in probe_ids:
        a = nodes[u]
        dists = _dijkstra(u, adj)
        for v, d_star in dists.items():
            if u == v:
                continue
            b = nodes[v]
            if a["floorId"] == b["floorId"]:
                mpu = float(floors_out[a["floorId"]]["metersPerUnit"])
                h_val = math.hypot(a["x"] - b["x"], a["y"] - b["y"]) * mpu
                if h_val > d_star + 0.08:
                    violations += 1
            elif a["buildingId"] == b["buildingId"]:
                dl = max(1, abs(a["level"] - b["level"]))
                if dl * safe_vert > d_star + 1e-6:
                    safe_vert = min(safe_vert, d_star / dl)
                if dl * min_vert > d_star + 0.08:
                    violations += 1
            else:
                if safe_inter > d_star + 1e-6:
                    safe_inter = min(safe_inter, d_star)
                if min_inter > d_star + 0.08:
                    violations += 1

    return violations, round(max(0.0, math.floor(safe_vert * 100) / 100.0), 2), round(max(0.0, math.floor(safe_inter * 100) / 100.0), 2)


def compile_campus(campus_dir: pathlib.Path) -> tuple[dict[str, Any], dict[str, Any], list[str]]:
    meta_path = campus_dir / "campus.meta.json"
    if not meta_path.exists():
        raise FileNotFoundError(f"Em falta: {meta_path}")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    campus_info = meta["campus"]
    campus_id = campus_info["id"]
    buildings = meta["buildings"]
    has_global_coords = all("campusOffsetM" in b for b in buildings)
    b_offsets = {b["id"]: b.get("campusOffsetM", {"x": 0.0, "y": 0.0}) for b in buildings}
    vert_pen = meta.get("verticalPenalties", {
        "stairs": {"distancePerFloorM": 6.0, "penaltyPerFloorM": 16.0},
        "elevator": {"distancePerFloorM": 3.5, "penaltyPerFloorM": 19.0},
        "ramp": {"distancePerFloorM": 10.0, "penaltyPerFloorM": 4.0},
    })
    transfer_seconds = meta.get("transferSeconds", {
        "stairsUpPerFloor": 16,
        "stairsDownPerFloor": 11,
        "elevatorWait": 14,
        "elevatorPerFloor": 5,
        "rampPerFloor": 10,
    })

    floors_dir = campus_dir / "floors"
    raw_files = sorted(floors_dir.glob("*.raw.json"))
    if not raw_files:
        raise RuntimeError(f"Sem ficheiros *.raw.json em {floors_dir}")

    warnings: list[str] = []
    floors_out: dict[str, Any] = {}
    nodes: dict[str, dict[str, Any]] = {}
    edges: list[dict[str, Any]] = []
    shafts: dict[str, list[tuple[int, str, str, bool, str]]] = collections.defaultdict(list)
    link_nodes: dict[str, str] = {}
    global_room_codes: dict[str, list[str]] = collections.defaultdict(list)
    unverified_pois = 0
    unverified_rooms = 0
    outline_issues = 0
    overlap_issues = 0

    for rf in raw_files:
        raw = json.loads(rf.read_text(encoding="utf-8"))
        fm = raw["meta"]
        floor_id = fm["floorId"]
        building_id = fm["buildingId"]
        level = int(fm["level"])
        mpu = float(fm["metersPerUnit"])
        off = b_offsets.get(building_id, {"x": 0.0, "y": 0.0})
        outline = raw.get("outline", [])

        def to_global(x: float, y: float) -> tuple[float, float]:
            return (round(off["x"] + x * mpu, 2), round(off["y"] + y * mpu, 2))

        # 1) Expandir polilinhas de corredores em segmentos
        raw_segs: list[tuple[tuple[float, float], tuple[float, float]]] = []
        for poly in raw.get("corridors", []):
            for i in range(len(poly) - 1):
                a = (float(poly[i][0]), float(poly[i][1]))
                b = (float(poly[i + 1][0]), float(poly[i + 1][1]))
                if math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5:
                    raw_segs.append((a, b))

        if not raw_segs:
            raise ValueError(f"[{campus_id}/{floor_id}] Sem segmentos de corredor definidos.")

        # 2) Interseções par-a-par para dividir segmentos nos cruzamentos
        split_pts: list[list[tuple[float, float]]] = [[s[0], s[1]] for s in raw_segs]
        for i in range(len(raw_segs)):
            for j in range(i + 1, len(raw_segs)):
                inter = seg_intersection(raw_segs[i][0], raw_segs[i][1], raw_segs[j][0], raw_segs[j][1])
                if inter is not None:
                    split_pts[i].append(inter)
                    split_pts[j].append(inter)

        # Recolher todos os pontos a projetar nos corredores (portas, POIs, conectores)
        snap_targets: list[dict[str, Any]] = []
        rooms_raw = raw.get("rooms", [])
        for r_idx, room in enumerate(rooms_raw):
            doors = room.get("doors") or []
            if not doors:
                raise ValueError(f"[{campus_id}/{floor_id}] Sala {room['code']} sem coordenadas de porta.")
            for d_idx, dpt in enumerate(doors):
                snap_targets.append({
                    "group": "door",
                    "roomIdx": r_idx,
                    "doorIdx": d_idx,
                    "code": room["code"],
                    "x": float(dpt[0]),
                    "y": float(dpt[1]),
                    "kind": "door",
                    "accessible": True,
                })
            global_room_codes[room["code"]].append(floor_id)
            if outline:
                outside_pts = [pt for pt in room["polygon"] if not point_in_or_near_poly(pt[0], pt[1], outline)]
                if outside_pts:
                    outline_issues += 1
                    warnings.append(f"[{campus_id}/{floor_id}] Sala '{room['code']}' tem {len(outside_pts)} vértice(s) fora do outline.")
            if room.get("verified") is False:
                unverified_rooms += 1

        # Verificar sobreposição de polígonos entre salas do mesmo piso
        for i in range(len(rooms_raw)):
            for j in range(i + 1, len(rooms_raw)):
                if polygons_overlap(rooms_raw[i]["polygon"], rooms_raw[j]["polygon"], margin=1.5):
                    overlap_issues += 1
                    warnings.append(
                        f"[{campus_id}/{floor_id}] Sobreposição geométrica: '{rooms_raw[i]['code']}' ↔ '{rooms_raw[j]['code']}'."
                    )

        for p_idx, poi in enumerate(raw.get("pois", [])):
            if not poi.get("verified", False):
                unverified_pois += 1
            snap_targets.append({
                "group": "poi",
                "poiIdx": p_idx,
                "id": poi["id"],
                "x": float(poi["pos"][0]),
                "y": float(poi["pos"][1]),
                "kind": "poi",
                "accessible": True,
            })

        for c_idx, conn in enumerate(raw.get("connectors", [])):
            snap_targets.append({
                "group": "connector",
                "connIdx": c_idx,
                "conn": conn,
                "x": float(conn["pos"][0]),
                "y": float(conn["pos"][1]),
                "kind": conn["kind"],
                "accessible": bool(conn.get("accessible", conn["kind"] != "stairs")),
            })

        # Projetar cada alvo sobre o melhor segmento de corredor
        for target in snap_targets:
            best = None
            for s_idx, (a, b) in enumerate(raw_segs):
                qx, qy, t, dist = project_point_to_segment(target["x"], target["y"], a[0], a[1], b[0], b[1])
                if best is None or dist < best[0]:
                    best = (dist, s_idx, qx, qy)
            if best is None or best[0] > SNAP_RADIUS_UNITS:
                label = target.get("code") or target.get("id") or target.get("conn", {}).get("id")
                raise ValueError(
                    f"[{campus_id}/{floor_id}] Nó '{label}' a {best[0]:.1f}u do corredor (máximo {SNAP_RADIUS_UNITS}u)."
                )
            dist_m = best[0] * mpu
            if dist_m > FAR_SNAP_WARN_M:
                label = target.get("code") or target.get("id") or target.get("conn", {}).get("id")
                warnings.append(f"[{campus_id}/{floor_id}] Snap longo: '{label}' a {dist_m:.1f} m do corredor.")
            _, s_idx, qx, qy = best
            target["proj"] = (qx, qy)
            target["projDist"] = best[0]
            split_pts[s_idx].append((qx, qy))

        # 3) Criar nós de corredor deduplicados e arestas de corredor
        corr_node_map: dict[tuple[int, int], str] = {}
        corr_counter = 0

        def get_or_create_corr_node(x: float, y: float) -> str:
            nonlocal corr_counter
            k = point_key(x, y)
            if k in corr_node_map:
                return corr_node_map[k]
            for nid in corr_node_map.values():
                nd = nodes[nid]
                if math.hypot(nd["x"] - x, nd["y"] - y) <= MERGE_EPS_UNITS:
                    corr_node_map[k] = nid
                    return nid
            corr_counter += 1
            nid = f"n_{floor_id}_c{corr_counter}"
            gx, gy = to_global(x, y)
            nodes[nid] = {
                "buildingId": building_id,
                "floorId": floor_id,
                "level": level,
                "x": round(x, 1),
                "y": round(y, 1),
                "globalX": gx,
                "globalY": gy,
                "kind": "corridor",
                "accessible": True,
            }
            corr_node_map[k] = nid
            return nid

        seen_edges: set[tuple[str, str]] = set()

        def add_walk_edge(u: str, v: str):
            if u == v:
                return
            ek = (u, v) if u < v else (v, u)
            if ek in seen_edges:
                return
            seen_edges.add(ek)
            a, b = nodes[u], nodes[v]
            dist_m = round(math.hypot(a["x"] - b["x"], a["y"] - b["y"]) * mpu, 2)
            edges.append({
                "from": u,
                "to": v,
                "type": "walk",
                "distanceM": max(dist_m, 0.1),
                "penaltyM": 0.0,
                "accessible": True,
                "bidirectional": True,
            })

        for s_idx, (a, b) in enumerate(raw_segs):
            ax, ay = a
            dx, dy = b[0] - ax, b[1] - ay
            l2 = dx * dx + dy * dy
            pts = split_pts[s_idx]
            pts.sort(key=lambda p: ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2)
            prev_id = None
            for px, py in pts:
                nid = get_or_create_corr_node(px, py)
                if prev_id is not None and prev_id != nid:
                    add_walk_edge(prev_id, nid)
                prev_id = nid

        # 4) Materializar nós de portas, POIs e conectores ligados ao nó projetado no corredor
        rooms_out = []
        room_door_nodes: dict[int, list[str]] = collections.defaultdict(list)
        poi_node_ids: dict[int, str] = {}

        for target in snap_targets:
            qx, qy = target["proj"]
            corr_nid = get_or_create_corr_node(qx, qy)
            tx, ty = target["x"], target["y"]
            gx, gy = to_global(tx, ty)

            if target["group"] == "door":
                safe_code = "".join(ch.lower() if ch.isalnum() else "_" for ch in target["code"]).strip("_")
                nid = f"n_{floor_id}_d_{safe_code}_{target['doorIdx']}"
                nodes[nid] = {
                    "buildingId": building_id,
                    "floorId": floor_id,
                    "level": level,
                    "x": round(tx, 1),
                    "y": round(ty, 1),
                    "globalX": gx,
                    "globalY": gy,
                    "kind": "door",
                    "accessible": True,
                }
                add_walk_edge(nid, corr_nid)
                room_door_nodes[target["roomIdx"]].append(nid)

            elif target["group"] == "poi":
                nid = f"n_{floor_id}_p_{target['id']}"
                nodes[nid] = {
                    "buildingId": building_id,
                    "floorId": floor_id,
                    "level": level,
                    "x": round(tx, 1),
                    "y": round(ty, 1),
                    "globalX": gx,
                    "globalY": gy,
                    "kind": "poi",
                    "accessible": True,
                }
                add_walk_edge(nid, corr_nid)
                poi_node_ids[target["poiIdx"]] = nid

            elif target["group"] == "connector":
                conn = target["conn"]
                nid = f"n_{floor_id}_k_{conn['id']}"
                nodes[nid] = {
                    "buildingId": building_id,
                    "floorId": floor_id,
                    "level": level,
                    "x": round(tx, 1),
                    "y": round(ty, 1),
                    "globalX": gx,
                    "globalY": gy,
                    "kind": conn["kind"],
                    "accessible": target["accessible"],
                    "label": conn.get("label", conn["kind"]),
                }
                if conn.get("shaftId"):
                    nodes[nid]["shaftId"] = conn["shaftId"]
                    shafts[conn["shaftId"]].append(
                        (level, nid, conn["kind"], target["accessible"], conn.get("label", conn["kind"]))
                    )
                if conn.get("linkId"):
                    nodes[nid]["linkId"] = conn["linkId"]
                    link_nodes[conn["linkId"]] = nid
                add_walk_edge(nid, corr_nid)

        for r_idx, room in enumerate(rooms_raw):
            safe_code = "".join(ch.lower() if ch.isalnum() else "_" for ch in room["code"]).strip("_")
            r_obj: dict[str, Any] = {
                "id": f"{campus_id}_{floor_id}_{safe_code}",
                "code": room["code"],
                "name": room["name"],
                "aliases": [a for a in room.get("aliases", []) if a],
                "externalCodes": [c for c in room.get("externalCodes", [room["code"]]) if c],
                "type": room["type"],
                "polygon": room["polygon"],
                "labelPos": room.get("labelPos") or polygon_centroid(room["polygon"]),
                "doorCoords": room.get("doors", []),
                "doorNodeIds": room_door_nodes[r_idx],
                "tags": room.get("tags", []),
            }
            for opt_key in ("capacity", "areaM2", "hours", "notes", "verified", "labelShort", "labelRotate"):
                if opt_key in room and room[opt_key] is not None:
                    if opt_key == "capacity":
                        r_obj[opt_key] = int(room[opt_key])
                    elif opt_key == "areaM2":
                        r_obj[opt_key] = round(float(room[opt_key]), 1)
                    else:
                        r_obj[opt_key] = room[opt_key]
            rooms_out.append(r_obj)

        pois_out = []
        for p_idx, poi in enumerate(raw.get("pois", [])):
            pois_out.append({
                "id": poi["id"],
                "name": poi["name"],
                "category": poi["category"],
                "pos": poi["pos"],
                "nodeId": poi_node_ids[p_idx],
                "notes": poi.get("notes", ""),
                "verified": bool(poi.get("verified", False)),
            })

        connectors_out = []
        for conn in raw.get("connectors", []):
            c_obj: dict[str, Any] = {
                "id": conn["id"],
                "kind": conn["kind"],
                "pos": conn["pos"],
                "accessible": bool(conn.get("accessible", conn["kind"] != "stairs")),
                "label": conn.get("label", conn["kind"]),
                "nodeId": f"n_{floor_id}_k_{conn['id']}",
            }
            if conn.get("shaftId"):
                c_obj["shaftId"] = conn["shaftId"]
            if conn.get("linkId"):
                c_obj["linkId"] = conn["linkId"]
            if conn.get("notes"):
                c_obj["notes"] = conn["notes"]
            connectors_out.append(c_obj)

        floor_obj: dict[str, Any] = {
            "id": floor_id,
            "buildingId": building_id,
            "level": level,
            "code": fm["code"],
            "schematic": bool(fm.get("schematic", False)),
            "viewBox": fm["viewBox"],
            "metersPerUnit": mpu,
            "outline": outline,
            "courtyards": raw.get("courtyards", []),
            "corridorVisuals": raw.get("corridors", []),
            "rooms": rooms_out,
            "pois": pois_out,
            "connectors": connectors_out,
        }
        if raw.get("features"):
            floor_obj["features"] = raw["features"]
        if "northAngle" in fm:
            floor_obj["northAngle"] = fm["northAngle"]
        if fm.get("subtitle"):
            floor_obj["subtitle"] = fm["subtitle"]
        floors_out[floor_id] = floor_obj

    for code, fids in sorted(global_room_codes.items()):
        if len(fids) > 1:
            warnings.append(f"[{campus_id}] Código de sala duplicado entre pisos: '{code}' em {fids}.")

    # 5) Ligar colunas verticais (shafts) ordenadamente por piso
    for shaft_id, items in shafts.items():
        items.sort(key=lambda x: x[0])
        for i in range(len(items) - 1):
            lvl_a, nid_a, kind_a, acc_a, lbl_a = items[i]
            lvl_b, nid_b, kind_b, acc_b, lbl_b = items[i + 1]
            diff = max(1, abs(lvl_b - lvl_a))
            vcfg = vert_pen.get(kind_a, vert_pen["stairs"])
            edges.append({
                "from": nid_a,
                "to": nid_b,
                "type": kind_a,
                "distanceM": round(vcfg["distancePerFloorM"] * diff, 2),
                "penaltyM": round(vcfg["penaltyPerFloorM"] * diff, 2),
                "accessible": bool(acc_a and acc_b and kind_a != "stairs"),
                "bidirectional": True,
                "label": lbl_a,
            })

    # 6) Ligar passadiços e ligações exteriores inter-edifício
    for link in meta.get("interBuildingLinks", []):
        u = link_nodes.get(link["fromLinkId"])
        v = link_nodes.get(link["toLinkId"])
        if not u or not v:
            raise ValueError(f"[{campus_id}] Ligação inter-edifício inválida: {link['fromLinkId']} <-> {link['toLinkId']}")
        edges.append({
            "from": u,
            "to": v,
            "type": link["type"],
            "distanceM": float(link["distanceM"]),
            "penaltyM": float(link.get("penaltyM", 0.0)),
            "accessible": bool(link.get("accessible", True)),
            "bidirectional": True,
            "label": link.get("label", link["type"]),
        })

    # 7) Calcular mínimos reais + auditoria de admissibilidade via Dijkstra real
    vert_std = []
    vert_acc = []
    inter_costs = []
    for e in edges:
        a, b = nodes[e["from"]], nodes[e["to"]]
        total_cost = e["distanceM"] + e["penaltyM"]
        if a["buildingId"] == b["buildingId"] and a["level"] != b["level"]:
            per_floor = total_cost / max(1, abs(a["level"] - b["level"]))
            vert_std.append(per_floor)
            if e["accessible"] and e["type"] != "stairs":
                vert_acc.append(per_floor)
        if a["buildingId"] != b["buildingId"]:
            inter_costs.append(total_cost)

    min_vert_std = round(min(vert_std), 2) if vert_std else 0.0
    min_vert_acc = round(min(vert_acc), 2) if vert_acc else 0.0
    min_inter = round(min(inter_costs), 2) if inter_costs else 0.0

    # Garantir que atalhos multi-salto nunca violam h <= h*
    viol_std, safe_vert_std, safe_inter_std = audit_admissibility(
        nodes, edges, floors_out, min_vert_std, min_inter, accessible_only=False
    )
    viol_acc, safe_vert_acc, safe_inter_acc = audit_admissibility(
        nodes, edges, floors_out, min_vert_acc, min_inter, accessible_only=True
    )
    min_vert_std = safe_vert_std
    min_vert_acc = safe_vert_acc
    min_inter = min(safe_inter_std, safe_inter_acc) if inter_costs else 0.0

    if viol_std or viol_acc:
        # Re-auditar com limites ajustados; se persistir violação intra-piso, abortar
        v2_std, _, _ = audit_admissibility(nodes, edges, floors_out, min_vert_std, min_inter, False)
        v2_acc, _, _ = audit_admissibility(nodes, edges, floors_out, min_vert_acc, min_inter, True)
        if v2_std or v2_acc:
            raise RuntimeError(f"[{campus_id}] Violação persistente de admissibilidade A*: std={v2_std}, acc={v2_acc}")

    # 8) Auditoria BFS de conectividade (modo standard e acessível)
    adj_std: dict[str, list[str]] = collections.defaultdict(list)
    adj_acc: dict[str, list[str]] = collections.defaultdict(list)
    for e in edges:
        adj_std[e["from"]].append(e["to"])
        if e.get("bidirectional", True):
            adj_std[e["to"]].append(e["from"])
        if e["accessible"] and e["type"] != "stairs":
            adj_acc[e["from"]].append(e["to"])
            if e.get("bidirectional", True):
                adj_acc[e["to"]].append(e["from"])

    def bfs(start: str, adj: dict[str, list[str]]) -> set[str]:
        vis = {start}
        q = collections.deque([start])
        while q:
            cur = q.popleft()
            for nxt in adj.get(cur, []):
                if nxt not in vis:
                    vis.add(nxt)
                    q.append(nxt)
        return vis

    door_ids = [nid for nid, nd in nodes.items() if nd["kind"] == "door"]
    if not door_ids:
        raise RuntimeError(f"[{campus_id}] Nenhum nó de porta gerado.")

    vis_std = bfs(door_ids[0], adj_std)
    missing_std = [nid for nid in door_ids if nid not in vis_std]
    if missing_std:
        raise RuntimeError(f"[{campus_id}] Grafo desconexo! {len(missing_std)} portas inacessíveis (ex.: {missing_std[:5]})")

    vis_acc = bfs(door_ids[0], adj_acc)
    missing_acc = [nid for nid in door_ids if nid not in vis_acc]
    if missing_acc:
        raise RuntimeError(f"[{campus_id}] Grafo ACESSÍVEL desconexo! {len(missing_acc)} portas sem acesso por elevador/rampa (ex.: {missing_acc[:5]})")

    total_rooms = sum(len(f["rooms"]) for f in floors_out.values())
    total_pois = sum(len(f["pois"]) for f in floors_out.values())

    bundle: dict[str, Any] = {
        "schemaVersion": "1.1",
        "campus": campus_info,
        "buildings": buildings,
        "floors": floors_out,
        "graph": {
            "meta": {
                "costUnit": "meters_equivalent",
                "hasGlobalCoords": has_global_coords,
                "minVerticalCost": {"standard": min_vert_std, "accessible": min_vert_acc},
                "minInterBuildingCost": min_inter,
                "transferSeconds": transfer_seconds,
            },
            "nodes": nodes,
            "edges": edges,
        },
    }
    if meta.get("overview"):
        bundle["overview"] = meta["overview"]
    if meta.get("transit"):
        bundle["transit"] = meta["transit"]
    if meta.get("emergency"):
        bundle["emergency"] = meta["emergency"]

    payload = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"))
    data_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:10]

    summary = {
        "id": campus_id,
        "name": campus_info["name"],
        "shortName": campus_info.get("shortName", campus_info["name"]),
        "address": campus_info.get("address", ""),
        "dataUrl": f"data/campuses/{campus_id}.json",
        "version": campus_info.get("version", "0.6.0"),
        "dataHash": data_hash,
        "buildingsCount": len(buildings),
        "floorsCount": len(floors_out),
        "roomsCount": total_rooms,
        "poisCount": total_pois,
        "unverifiedPoisCount": unverified_pois,
        "unverifiedRoomsCount": unverified_rooms,
        "outlineIssuesCount": outline_issues,
        "overlapIssuesCount": overlap_issues,
        "nodesCount": len(nodes),
        "edgesCount": len(edges),
    }
    return bundle, summary, warnings


def main() -> int:
    parser = argparse.ArgumentParser(description="Compila e audita mapas do Mapa ISCTE IA.")
    parser.add_argument("--strict", action="store_true", help="Falha se existirem erros de outline/sobreposição.")
    args = parser.parse_args()

    root = pathlib.Path(__file__).resolve().parent.parent
    sources_root = root / "sources"
    data_root = root / "data"
    campuses_out = data_root / "campuses"
    campuses_out.mkdir(parents=True, exist_ok=True)

    campus_dirs = sorted(p for p in sources_root.iterdir() if p.is_dir() and (p / "campus.meta.json").exists())
    if not campus_dirs:
        print("ERRO: Nenhum campus encontrado em sources/", file=sys.stderr)
        return 1

    order = {"lisboa": 0, "sintra": 1}
    campus_dirs.sort(key=lambda p: (order.get(p.name, 99), p.name))

    summaries = []
    all_warnings: list[str] = []
    changed_any = False

    for cdir in campus_dirs:
        bundle, summary, warns = compile_campus(cdir)
        out_file = campuses_out / f"{summary['id']}.json"
        status = atomic_write_text(out_file, json.dumps(bundle, ensure_ascii=False, separators=(",", ":")))
        if status != "inalterado":
            changed_any = True
        summaries.append(summary)
        all_warnings.extend(warns)
        print(
            f"[{status}] {out_file.relative_to(root)} (#{summary['dataHash']}) — "
            f"{summary['buildingsCount']} edif., {summary['floorsCount']} pisos, "
            f"{summary['roomsCount']} salas, {summary['poisCount']} POIs, "
            f"{summary['nodesCount']} nós / {summary['edgesCount']} arestas | "
            f"BFS + A* h<=h* OK | outline={summary['outlineIssuesCount']} overlap={summary['overlapIssuesCount']} unvPOI={summary['unverifiedPoisCount']}"
        )

    if all_warnings:
        print(f"\nAVISOS GEOMÉTRICOS ({len(all_warnings)}):")
        for w in all_warnings[:25]:
            print(f"  - {w}")
        if len(all_warnings) > 25:
            print(f"  ... (+{len(all_warnings) - 25} avisos)")

    manifest_path = data_root / "manifest.json"
    existing_gen = None
    if manifest_path.exists() and not changed_any:
        try:
            existing_gen = json.loads(manifest_path.read_text(encoding="utf-8")).get("generatedAt")
        except Exception:
            existing_gen = None

    manifest = {
        "schemaVersion": "1.1",
        "generatedAt": existing_gen or dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "defaultCampusId": "lisboa",
        "campuses": summaries,
    }
    m_status = atomic_write_text(manifest_path, json.dumps(manifest, ensure_ascii=False, indent=2))
    print(f"[{m_status}] data/manifest.json")

    if args.strict and any(s["outlineIssuesCount"] or s["overlapIssuesCount"] for s in summaries):
        print("ERRO (--strict): Existem defeitos geométricos de outline/sobreposição.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
