"""Exporta el polígono vectorial oficial del contorno exterior de la Comunitat Valenciana (EPSG:4326)."""
from __future__ import annotations

import pathlib

import geopandas as gpd
from shapely.ops import unary_union
from shapely.validation import make_valid

from config import COORD_PRECISION, CRS_EXPORT, CRS_METRIC, RAW_DIR, WEB_DATA_DIR


def export_cv_outer_border() -> pathlib.Path:
    WEB_DATA_DIR.mkdir(parents=True, exist_ok=True)
    mun_path = RAW_DIR / "icv_municipios_cv.gpkg"
    if not mun_path.exists():
        raise FileNotFoundError(f"No existe {mun_path}. Ejecute antes download_official_data.py.")

    mun = gpd.read_file(mun_path).to_crs(CRS_METRIC)
    # Disuelve los 542 municipios en una única geometría vectorial exterior (sin bordes internos).
    cv_geom = make_valid(unary_union(mun.geometry.apply(make_valid)))
    cv_geom = cv_geom.simplify(tolerance=20.0, preserve_topology=True)

    cv_gdf = gpd.GeoDataFrame(
        [{"id_unidad": "CV", "nombre": "Comunitat Valenciana", "origen_dato": "OFICIAL_CONSOLIDADO"}],
        geometry=[cv_geom],
        crs=CRS_METRIC,
    ).to_crs(CRS_EXPORT)

    dest = WEB_DATA_DIR / "comunitat_valenciana_contorno.geojson"
    cv_gdf.to_file(dest, driver="GeoJSON", coordinate_precision=COORD_PRECISION)
    print(f"[OK] Contorno vectorial CV exportado: {dest} ({dest.stat().st_size / 1024:.1f} KB)")
    return dest


if __name__ == "__main__":
    export_cv_outer_border()
