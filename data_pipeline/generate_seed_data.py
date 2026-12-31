"""
Generador determinista de muestra sintética etiquetada explícitamente como `MOCK` (PR2).

Propósito:
- Permitir validación unitaria del frontend y tests de integración CI en entornos sin caché
  de ficheros pesados (`raw_cache/`), cumpliendo la regla de trazabilidad (`origen_dato = "MOCK"`).
- IMPORTANTE: `verify_closure.py --strict` bloqueará cualquier despliegue final o grabación de
  vídeo si los artefactos en `web/data/` provienen de este generador MOCK en lugar de `--mode real`.
"""
from __future__ import annotations

import json
import math
from typing import Any

import geopandas as gpd
import numpy as np
import pandas as pd
from shapely.geometry import Point, Polygon

from config import (
    COORD_PRECISION,
    CRS_EXPORT,
    CRS_METRIC,
    FOCAL_MUNICIPALITIES,
    VERIFIED_GAUGE_RECORDS,
    WEB_DATA_DIR,
)
from schema_validator import validate_analytical_dataframe


def build_mock_pipeline_outputs() -> dict[str, Any]:
    """Genera un conjunto mínimo topológicamente válido en EPSG:25830 y exporta en EPSG:4326 con origen_dato='MOCK'."""
    WEB_DATA_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(20261019)

    centers_wgs84 = [
        ("46181", "Oliva", "La Safor", -0.119, 38.919, 6),
        ("03102", "Pego", "La Marina Alta", -0.118, 38.842, 4),
        ("03901", "Els Poblets", "La Marina Alta", 0.016, 38.849, 2),
        ("03082", "Jávea/Xàbia", "La Marina Alta", 0.163, 38.789, 6),
    ]

    records: list[dict[str, Any]] = []
    geoms: list[Polygon] = []
    for cod_ine, mun, comarca, lon0, lat0, n_sec in centers_wgs84:
        meta = FOCAL_MUNICIPALITIES[cod_ine]
        for idx in range(1, n_sec + 1):
            dlon = (idx % 3 - 1) * 0.018
            dlat = (idx // 3 - 0.5) * 0.016
            c_lon, c_lat = lon0 + dlon, lat0 + dlat
            poly = Polygon([
                (c_lon - 0.0085, c_lat - 0.0075),
                (c_lon + 0.0085, c_lat - 0.0075),
                (c_lon + 0.0085, c_lat + 0.0075),
                (c_lon - 0.0085, c_lat + 0.0075),
            ])
            geoms.append(poly)
            pob = int(rng.integers(1100, 2900))
            pct65 = round(float(rng.uniform(18.0, 36.0)), 1)
            pct_uni = round(float(rng.uniform(22.0, 41.0)), 1)
            edad_m = round(float(rng.uniform(41.5, 53.0)), 1)
            huella = round(float(rng.uniform(12.0, 95.0)), 2)
            disc = round(float(huella * rng.uniform(0.22, 0.48)), 2)
            records.append({
                "id_unidad": f"{cod_ine}01{idx:03d}",
                "cod_ine_mun": cod_ine,
                "municipio": mun,
                "comarca": comarca,
                "eje_focal": True,
                "cuenca_sector": meta["cuenca_sector"],
                "pob_total_hab": pob,
                "pct_pob_65_mas": pct65,
                "pct_hogares_unipersonales": pct_uni,
                "edad_media_anos": edad_m,
                "renta_media_hogar_eur": round(float(rng.uniform(24500, 39800)), 0),
                "pob_65_mas_hab": int(round(pob * pct65 / 100.0)),
                "indice_fragilidad_unipersonal_65": round((pct65 * pct_uni) / 100.0, 2),
                "sup_patricova_ha": round(float(huella * 0.85), 2),
                "sup_patricova_alta_ha": round(float(huella * 0.40), 2),
                "sup_patricova_geomorf_ha": round(float(huella * 0.45), 2),
                "sup_dana_2024_ha": round(float(rng.uniform(0.0, 6.0)), 2),
                "sup_dana_adam_2026_ha": huella,
                "sup_huella_acum_2022_2026_ha": huella,
                "sup_discordancia_ha": disc,
                "tasa_discordancia_cartografica_pct": round(100.0 * disc / huella, 2),
                "precip_max_episodio_mm": round(float(rng.uniform(310.0, 640.0)), 1),
                "ratio_presion_estacional": meta["factor_presion_estacional_base"],
                "indice_ivsi": round(float(rng.uniform(35.0, 89.0)), 2),
                "altitud_media_m": round(float(rng.uniform(2.5, 48.0)), 1),
                "imputado_flag": True,
                "metodo_imputacion": "SINTETICO_MOCK_PR2",
                "origen_dato": "MOCK",
            })

    gdf = gpd.GeoDataFrame(records, geometry=geoms, crs=CRS_EXPORT).to_crs(CRS_METRIC)
    gdf["sup_unidad_ha"] = (gdf.geometry.area / 10_000.0).round(2)
    gdf["densidad_hab_km2"] = (gdf["pob_total_hab"] / (gdf["sup_unidad_ha"] / 100.0)).round(2)
    gdf["pct_unidad_inundada_obs"] = np.clip((100.0 * gdf["sup_huella_acum_2022_2026_ha"] / gdf["sup_unidad_ha"]).round(2), 0.0, 100.0)
    gdf["pct_cobertura_patricova"] = np.clip((100.0 * gdf["sup_patricova_ha"] / gdf["sup_unidad_ha"]).round(2), 0.0, 100.0)
    gdf["pob_expuesta_estimada_hab"] = (gdf["pob_total_hab"] * (gdf["pct_unidad_inundada_obs"] / 100.0)).round().astype(int)
    gdf["pob_potencial_otono_hab"] = (gdf["pob_expuesta_estimada_hab"] * gdf["ratio_presion_estacional"]).round().astype(int)

    audit_sec = validate_analytical_dataframe(pd.DataFrame(gdf.drop(columns="geometry")), "secciones_eje_estudio[MOCK]")

    gdf_wgs = gdf.to_crs(CRS_EXPORT)
    gdf_wgs.to_file(WEB_DATA_DIR / "secciones_eje_estudio.geojson", driver="GeoJSON", coordinate_precision=COORD_PRECISION)
    gdf_wgs.to_file(WEB_DATA_DIR / "municipios_cv_contextual.geojson", driver="GeoJSON", coordinate_precision=COORD_PRECISION)

    # Estaciones verificadas
    g_pts = gpd.GeoDataFrame(
        VERIFIED_GAUGE_RECORDS,
        geometry=[Point(r["lon"], r["lat"]) for r in VERIFIED_GAUGE_RECORDS],
        crs=CRS_EXPORT,
    )
    g_pts["origen_dato"] = "MOCK"
    g_pts.to_file(WEB_DATA_DIR / "estaciones_pluviometria_episodios.geojson", driver="GeoJSON", coordinate_precision=COORD_PRECISION)

    # Capas auxiliares MOCK mínimas
    empty_pat = gdf_wgs[["id_unidad", "sup_patricova_ha", "geometry"]].head(4).copy()
    empty_pat["id_recinto"] = empty_pat["id_unidad"]
    empty_pat["nivel_patricova"] = ["Nivel 1", "Nivel 2", "Nivel 4", "Geomorfológica"]
    empty_pat["peligrosidad_etiqueta"] = ["Alta (T=25, >0.8m)", "Media (T=100, >0.8m)", "Frecuente (<0.8m)", "Geomorfológica / Marjal"]
    empty_pat["sup_recinto_ha"] = empty_pat["sup_patricova_ha"]
    empty_pat["origen_dato"] = "MOCK"
    empty_pat[["id_recinto", "nivel_patricova", "peligrosidad_etiqueta", "sup_recinto_ha", "origen_dato", "geometry"]].to_file(
        WEB_DATA_DIR / "patricova_zonas.geojson", driver="GeoJSON", coordinate_precision=COORD_PRECISION
    )

    ev = gdf_wgs[["id_unidad", "sup_dana_adam_2026_ha", "sup_discordancia_ha", "geometry"]].head(4).copy()
    ev["id_huella"] = ev["id_unidad"]
    ev["id_episodio"] = "DANA_ADAM_2026_OCT"
    ev["fecha_pico"] = "2026-10-18"
    ev["fuente_cartografica"] = "MUESTRA SINTÉTICA MOCK"
    ev["naturaleza_huella"] = "ESTIMADO_PROXY"
    ev["sup_huella_ha"] = ev["sup_dana_adam_2026_ha"]
    ev["sup_fuera_patricova_ha"] = ev["sup_discordancia_ha"]
    ev["origen_dato"] = "MOCK"
    ev[["id_huella", "id_episodio", "fecha_pico", "fuente_cartografica", "naturaleza_huella", "sup_huella_ha", "sup_fuera_patricova_ha", "origen_dato", "geometry"]].to_file(
        WEB_DATA_DIR / "eventos_inundacion_2022_2026.geojson", driver="GeoJSON", coordinate_precision=COORD_PRECISION
    )

    # Malla 3D sintética MOCK
    nx, ny = 32, 24
    lons = [round(-0.22 + i * (0.47 / (nx - 1)), 4) for i in range(nx)]
    lats = [round(38.73 + j * (0.23 / (ny - 1)), 4) for j in range(ny)]
    elevs = [round(max(0.0, 180.0 * math.sin(i / 5.0) * math.cos(j / 4.0)), 1) for j in range(ny) for i in range(nx)]
    (WEB_DATA_DIR / "relieve_3d_malla.json").write_text(
        json.dumps({"origen_dato": "MOCK", "nx": nx, "ny": ny, "bbox": [-0.22, 38.73, 0.25, 38.96], "lons": lons, "lats": lats, "elevations_m": elevs, "columns": []}),
        encoding="utf-8",
    )

    (WEB_DATA_DIR / "hallazgos_clave.json").write_text(
        json.dumps({"origen_dato": "MOCK", "questions": []}, indent=2), encoding="utf-8"
    )
    manifest = {
        "pipeline_mode": "mock",
        "video_closure_ready": False,
        "origen_dato": "MOCK",
        "warning": "DATOS SINTÉTICOS DE VALIDACIÓN UI. Ejecute `run_pipeline.py --mode real` antes de grabar el vídeo.",
        "validation": [audit_sec],
    }
    (WEB_DATA_DIR / "data_manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    return manifest
