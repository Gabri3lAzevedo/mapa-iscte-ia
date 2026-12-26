#!/usr/bin/env python3
"""Extrai polígonos reais do ISCTE-Sintra (OpenStreetMap / Overpass API) com cache local.

Edifícios alvo (confirmados no OSM):
- way/1573363533 — Iscte-Sintra – Escola de Tecnologias Digitais Aplicadas
- way/1573363525 — BNU
- way/1573363521 — Palacete

Guarda o cache bruto em sources_raw/sintra/osm_footprint.json (gitignored).
Idempotente: se o cache já existir, reutiliza-o (usar --refresh para voltar a consultar).
"""

from __future__ import annotations
import argparse
import json
import math
import pathlib
import sys
import urllib.parse
import urllib.request
from typing import Any

TARGET_WAYS = {
    1573363533: "campus_iscte_sintra",
    1573363525: "bnu",
    1573363521: "palacete",
}

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
]


def fetch_overpass(query: str) -> dict[str, Any]:
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for url in OVERPASS_ENDPOINTS:
        req = urllib.request.Request(
            url,
            data=data,
            headers={"User-Agent": "MapaISCTE-IA/1.1 (academic open-source project)"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as exc:
            last_err = exc
            print(f"[aviso] Falha em {url}: {exc}", file=sys.stderr)
    raise RuntimeError(f"Não foi possível consultar a Overpass API: {last_err}")


def build_query() -> str:
    ids = ",".join(str(wid) for wid in TARGET_WAYS)
    return f"""[out:json][timeout:30];
(
  way(id:{ids});
)->.targets;
.targets out body geom;
(
  way(around.targets:85)["highway"];
  way(around.targets:70)["building"];
  way(around.targets:70)["landuse"~"grass|recreation_ground"];
  way(around.targets:70)["leisure"~"park|garden"];
  way(around.targets:75)["amenity"="parking"];
);
out body geom;
"""


def project_equirect(lat: float, lon: float, lat0: float, lon0: float) -> tuple[float, float]:
    """Projeção equiretangular local em metros (Norte para cima -> y negativo cresce para sul)."""
    r_earth = 6371000.0
    x = math.radians(lon - lon0) * math.cos(math.radians(lat0)) * r_earth
    y = -math.radians(lat - lat0) * r_earth
    return (x, y)


def poly_area_m2(pts: list[tuple[float, float]]) -> float:
    if len(pts) < 3:
        return 0.0
    s = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2.0


def main() -> int:
    parser = argparse.ArgumentParser(description="Obtém polígonos OSM reais do ISCTE-Sintra.")
    parser.add_argument("--refresh", action="store_true", help="Ignora o cache e volta a consultar a Overpass API.")
    args = parser.parse_args()

    root = pathlib.Path(__file__).resolve().parent.parent
    cache_path = root / "sources_raw" / "sintra" / "osm_footprint.json"
    cache_path.parent.mkdir(parents=True, exist_ok=True)

    if cache_path.exists() and not args.refresh:
        raw = json.loads(cache_path.read_text(encoding="utf-8"))
        print(f"[cache] Reutilizado {cache_path.relative_to(root)}")
    else:
        print("[overpass] A consultar geometrias reais do ISCTE-Sintra...")
        raw = fetch_overpass(build_query())
        cache_path.write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"[gravado] {cache_path.relative_to(root)} ({len(raw.get('elements', []))} elementos)")

    elements = raw.get("elements", [])
    by_id = {e["id"]: e for e in elements if e.get("type") == "way"}

    found = [wid for wid in TARGET_WAYS if wid in by_id]
    print(f"Alvos encontrados: {len(found)}/{len(TARGET_WAYS)}")

    all_pts = []
    for wid in found:
        for g in by_id[wid].get("geometry", []):
            all_pts.append((g["lat"], g["lon"]))
    if not all_pts:
        print("ERRO: Nenhum edifício alvo devolvido pelo OSM.", file=sys.stderr)
        return 1

    lat0 = sum(p[0] for p in all_pts) / len(all_pts)
    lon0 = sum(p[1] for p in all_pts) / len(all_pts)
    print(f"Origem local (lat0, lon0) = ({lat0:.6f}, {lon0:.6f})")

    for wid, key in TARGET_WAYS.items():
        w = by_id.get(wid)
        if not w:
            print(f"  [falta] way/{wid} ({key})")
            continue
        geom = w.get("geometry", [])
        pts_m = [project_equirect(g["lat"], g["lon"], lat0, lon0) for g in geom]
        if len(pts_m) > 2 and math.hypot(pts_m[0][0] - pts_m[-1][0], pts_m[0][1] - pts_m[-1][1]) < 0.05:
            pts_m = pts_m[:-1]
        xs = [p[0] for p in pts_m]
        ys = [p[1] for p in pts_m]
        area = poly_area_m2(pts_m)
        print(
            f"  [ok] way/{wid} ({key}) name={w.get('tags', {}).get('name', '?')!r} "
            f"verts={len(pts_m)} size={max(xs)-min(xs):.1f}×{max(ys)-min(ys):.1f} m area≈{area:.1f} m² "
            f"tags={w.get('tags', {})}"
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
