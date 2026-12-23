#!/usr/bin/env python3
"""Compilador determinístico de plantas (.raw.json -> data/campuses/<campus>.json).

Etapas:
1. Valida campus.meta.json e todos os *.raw.json do campus.
2. Interseta segmentos de corredores e gera nós de junção.
3. Projeta ortogonalmente todas as portas, POIs e conectores sobre o corredor mais próximo
   (dividindo o segmento automaticamente) e grava doorNodeIds / nodeId no output.
4. Gera arestas verticais (por shaftId) e ligações inter-edifício (por linkId).
5. Calcula minVerticalCost (standard e accessible) e minInterBuildingCost para garantir
   admissibilidade matemática estrita no motor A* (js/astar.js).
6. Executa auditoria BFS de conectividade global e aborta em caso de salas/nós isolados.
"""

from __future__ import annotations
import collections
import datetime as dt
import json
import math
import os
import pathlib
import sys
import tempfile
import time
from typing import Any

SNAP_RADIUS_UNITS = 95.0
MERGE_EPS_UNITS = 1.5


def atomic_write_text(path: pathlib.Path, content: str) -> str:
    content = content.replace("\r\n", "\n").replace("\r", "\n")
    if not content.endswith("\n"):
        content += "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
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
        return "atualizado" if path.exists() else "criado"
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def polygon_centroid(poly: list[list[float]]) -> list[float]:
    if not poly:
        return [0.0, 0.0]
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    return [round(sum(xs) / len(xs), 1), round(sum(ys) / len(ys), 1)]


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


def compile_campus(campus_dir: pathlib.Path) -> tuple[dict[str, Any], dict[str, Any]]:
    meta_path = campus_dir / "campus.meta.json"
    if not meta_path.exists():
        raise FileNotFoundError(f"Em falta: {meta_path}")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    campus_info = meta["campus"]
    campus_id = campus_info["id"]
    buildings = meta["buildings"]
    b_offsets = {b["id"]: b.get("campusOffsetM", {"x": 0.0, "y": 0.0}) for b in buildings}
    vert_pen = meta.get("verticalPenalties", {
        "stairs": {"distancePerFloorM": 6.0, "penaltyPerFloorM": 16.0},
        "elevator": {"distancePerFloorM": 3.5, "penaltyPerFloorM": 19.0},
        "ramp": {"distancePerFloorM": 10.0, "penaltyPerFloorM": 4.0},
    })

    floors_dir = campus_dir / "floors"
    raw_files = sorted(floors_dir.glob("*.raw.json"))
    if not raw_files:
        raise RuntimeError(f"Sem ficheiros *.raw.json em {floors_dir}")

    floors_out: dict[str, Any] = {}
    nodes: dict[str, dict[str, Any]] = {}
    edges: list[dict[str, Any]] = []
    shafts: dict[str, list[tuple[int, str, str, bool, str]]] = collections.defaultdict(list)
    link_nodes: dict[str, str] = {}

    for rf in raw_files:
        raw = json.loads(rf.read_text(encoding="utf-8"))
        fm = raw["meta"]
        floor_id = fm["floorId"]
        building_id = fm["buildingId"]
        level = int(fm["level"])
        mpu = float(fm["metersPerUnit"])
        off = b_offsets.get(building_id, {"x": 0.0, "y": 0.0})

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
        for r_idx, room in enumerate(raw.get("rooms", [])):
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

        for p_idx, poi in enumerate(raw.get("pois", [])):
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
            # Verificar proximidade com nós já existentes (evitar fronteiras de célula)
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

        for r_idx, room in enumerate(raw.get("rooms", [])):
            safe_code = "".join(ch.lower() if ch.isalnum() else "_" for ch in room["code"]).strip("_")
            rooms_out.append({
                "id": f"{campus_id}_{floor_id}_{safe_code}",
                "code": room["code"],
                "name": room["name"],
                "aliases": [a for a in room.get("aliases", []) if a],
                "externalCodes": [c for c in room.get("externalCodes", [room["code"]]) if c],
                "type": room["type"],
                "polygon": room["polygon"],
                "labelPos": room.get("labelPos") or polygon_centroid(room["polygon"]),
                "doorNodeIds": room_door_nodes[r_idx],
                "tags": room.get("tags", []),
            })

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
            connectors_out.append({
                "id": conn["id"],
                "kind": conn["kind"],
                "pos": conn["pos"],
                "accessible": bool(conn.get("accessible", conn["kind"] != "stairs")),
                "label": conn.get("label", conn["kind"]),
                "nodeId": f"n_{floor_id}_k_{conn['id']}",
            })

        floors_out[floor_id] = {
            "id": floor_id,
            "buildingId": building_id,
            "level": level,
            "code": fm["code"],
            "schematic": bool(fm.get("schematic", False)),
            "viewBox": fm["viewBox"],
            "metersPerUnit": mpu,
            "outline": raw.get("outline", []),
            "courtyards": raw.get("courtyards", []),
            "corridorVisuals": raw.get("corridors", []),
            "rooms": rooms_out,
            "pois": pois_out,
            "connectors": connectors_out,
        }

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

    # 7) Calcular mínimos reais de custo para garantir admissibilidade estrita da heurística A*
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

    bundle = {
        "schemaVersion": "1.0",
        "campus": campus_info,
        "buildings": buildings,
        "floors": floors_out,
        "graph": {
            "meta": {
                "costUnit": "meters_equivalent",
                "hasGlobalCoords": False,
                "minVerticalCost": {"standard": min_vert_std, "accessible": min_vert_acc},
                "minInterBuildingCost": min_inter,
            },
            "nodes": nodes,
            "edges": edges,
        },
    }

    summary = {
        "id": campus_id,
        "name": campus_info["name"],
        "shortName": campus_info.get("shortName", campus_info["name"]),
        "address": campus_info.get("address", ""),
        "dataUrl": f"data/campuses/{campus_id}.json",
        "version": campus_info.get("version", "0.1.0"),
        "buildingsCount": len(buildings),
        "floorsCount": len(floors_out),
        "roomsCount": total_rooms,
        "poisCount": total_pois,
        "nodesCount": len(nodes),
        "edgesCount": len(edges),
    }
    return bundle, summary


def main() -> int:
    root = pathlib.Path(__file__).resolve().parent.parent
    sources_root = root / "sources"
    data_root = root / "data"
    campuses_out = data_root / "campuses"
    campuses_out.mkdir(parents=True, exist_ok=True)

    campus_dirs = sorted(p for p in sources_root.iterdir() if p.is_dir() and (p / "campus.meta.json").exists())
    if not campus_dirs:
        print("ERRO: Nenhum campus encontrado em sources/", file=sys.stderr)
        return 1

    summaries = []
    # Lisboa primeiro como arranque v0.1
    order = {"lisboa": 0, "sintra": 1}
    campus_dirs.sort(key=lambda p: (order.get(p.name, 99), p.name))

    for cdir in campus_dirs:
        bundle, summary = compile_campus(cdir)
        out_file = campuses_out / f"{summary['id']}.json"
        status = atomic_write_text(out_file, json.dumps(bundle, ensure_ascii=False, separators=(",", ":")))
        summaries.append(summary)
        print(
            f"[{status}] {out_file.relative_to(root)} — "
            f"{summary['buildingsCount']} edifícios, {summary['floorsCount']} pisos, "
            f"{summary['roomsCount']} salas, {summary['poisCount']} POIs, "
            f"{summary['nodesCount']} nós / {summary['edgesCount']} arestas (BFS 100% OK)"
        )

    manifest = {
        "schemaVersion": "1.0",
        "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "defaultCampusId": "lisboa",
        "campuses": summaries,
    }
    m_status = atomic_write_text(data_root / "manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
    print(f"[{m_status}] data/manifest.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
