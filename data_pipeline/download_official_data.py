"""
Descargador reproducible de fuentes oficiales abiertas (PR2).

Fuentes institucionales descargadas a `data_pipeline/raw_cache/`:
1. ICV / IDEV (WFS OGC 2.0.0):
   - Delimitaciones municipales de la Comunitat Valenciana (542 municipios): `0105_Delimitaciones` (`ms:ICV.Municipios`)
   - PATRICOVA Peligrosidad por Inundación: `0701_InfraestructuraVerde` (`ms:IVR.Inundacion`) + capa geomorfológica ArcGIS REST
   - DANA 29/10/2024: `2702_DANA2024` (`ms:DANA2024.ZonasInundadas.HuellaInundacion` y `ms:DANA2024.AVSRE.NivelRiesgoMunicipal`)
   - DANA Adam 18-19/10/2026: `2702_DANAAdam2026` (`ms:ZonasInundadas.HuellaInundacion`, `ms:CEMS.AreaInundada`, `ms:ZonasInundadas.AlturaAgua.SGRT`)
2. GVA Dades Obertes:
   - Seccionado censal oficial CV (`ca_seccion_censal_20261205.geojson`)
3. INE (Instituto Nacional de Estadística - ADRH por Sección Censal, corte 2024):
   - Alicante (03): Tablas `30833` (Renta) y `30841` (Indicadores demográficos y hogares unipersonales)
   - Castellón (12): Tablas `30962` (Renta) y `30970` (Indicadores demográficos y hogares unipersonales)
   - Valencia (46): Tablas `31250` (Renta) y `31258` (Indicadores demográficos y hogares unipersonales)
4. Relieve Topográfico Real (Copernicus DEM GLO-30/90 vía Open-Meteo Elevation API):
   - Malla regular 72x54 sobre el anfiteatro orográfico La Safor - La Marina Alta (Oliva, Pego, Els Poblets, Jávea, Segària, Montgó).
5. Motor Cartográfico Open Source en local (`web/vendor/maplibre/`):
   - MapLibre GL JS v4.7.1 (`maplibre-gl.js` + `maplibre-gl.css`) para operación 100% determinista sin rotura de CDN.
"""
from __future__ import annotations

import hashlib
import json
import math
import pathlib
import struct
import time
import zlib
from typing import Any

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
RAW_DIR = pathlib.Path(__file__).resolve().parent / "raw_cache"
VENDOR_DIR = ROOT_DIR / "web" / "vendor" / "maplibre"

HEADERS = {
    "User-Agent": "PR2-Geospatial-ETL/1.0 (Universitat Oberta / Open Science; Marius Bulat Simon)"
}

DOWNLOAD_TARGETS: list[dict[str, Any]] = [
    {
        "key": "icv_municipios_cv",
        "filename": "icv_municipios_cv.gpkg",
        "url": (
            "https://terramapas.icv.gva.es/0105_Delimitaciones"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:ICV.Municipios&outputformat=gpkg"
        ),
        "fallback_url": (
            "https://terramapas.icv.gva.es/0105_Delimitaciones"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:ICV.Municipios&outputFormat=application/json;%20subtype=geojson"
        ),
        "source": "Institut Cartogràfic Valencià (ICV) - WFS 0105_Delimitaciones",
        "license": "CC BY 4.0",
        "min_bytes": 50_000,
    },
    {
        "key": "gva_secciones_censales",
        "filename": "gva_secciones_censales_2026.geojson",
        "url": (
            "https://dadesobertes.gva.es/dataset/c78b4f62-bbd6-4bc0-a6d3-c853faca7b5f"
            "/resource/333e346f-85b4-4c06-a78a-45685ff47026/download/ca_seccion_censal_20261205.geojson"
        ),
        "source": "GVA Dades Obertes - Secciones Censales Comunitat Valenciana (dic. 2026)",
        "license": "CC BY 4.0",
        "min_bytes": 500_000,
    },
    {
        "key": "icv_patricova_inundacion",
        "filename": "icv_patricova_inundacion.gpkg",
        "url": (
            "https://terramapas.icv.gva.es/0701_InfraestructuraVerde"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:IVR.Inundacion&outputformat=gpkg"
        ),
        "fallback_url": (
            "https://terramapas.icv.gva.es/0701_InfraestructuraVerde"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:IVR.Inundacion&outputFormat=application/geopackage%2Bsqlite3"
        ),
        "source": "ICV - WFS 0701_InfraestructuraVerde (PATRICOVA Peligrosidad por Inundación)",
        "license": "CC BY 4.0",
        "min_bytes": 200_000,
    },
    {
        "key": "icv_dana2024_huella",
        "filename": "icv_dana2024_huella.gpkg",
        "url": (
            "https://terramapas.icv.gva.es/2702_DANA2024"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:DANA2024.ZonasInundadas.HuellaInundacion"
            "&outputformat=gpkg"
        ),
        "fallback_url": (
            "https://terramapas.icv.gva.es/2702_DANA2024"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:DANA2024.ZonasInundadas.HuellaInundacion"
            "&outputFormat=application/json;%20subtype=geojson"
        ),
        "source": "ICV - WFS 2702_DANA2024 (Huella de Inundación DANA 29/10/2024)",
        "license": "CC BY 4.0",
        "min_bytes": 50_000,
    },
    {
        "key": "icv_dana2024_riesgo_mun",
        "filename": "icv_dana2024_riesgo_mun.gpkg",
        "url": (
            "https://terramapas.icv.gva.es/00_DANA2024"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:DANA2024.AVSRE.NivelRiesgoMunicipal"
            "&outputformat=gpkg"
        ),
        "fallback_url": (
            "https://terramapas.icv.gva.es/00_DANA2024"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:DANA2024.AVSRE.NivelRiesgoMunicipal"
            "&outputFormat=application/json;%20subtype=geojson"
        ),
        "source": "ICV / AVSRE - Nivel de riesgo municipal DANA 29/10/2024",
        "license": "CC BY 4.0",
        "min_bytes": 15_000,
    },
    {
        "key": "icv_dana_adam_2026_huella",
        "filename": "icv_dana_adam_2026_huella.gpkg",
        "url": (
            "https://terramapas.icv.gva.es/2702_DANAAdam2026"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:ZonasInundadas.HuellaInundacion"
            "&outputformat=gpkg"
        ),
        "fallback_url": (
            "https://terramapas.icv.gva.es/2702_DANAAdam2026"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:ZonasInundadas.HuellaInundacion"
            "&outputFormat=application/json;%20subtype=geojson"
        ),
        "source": "ICV - WFS 2702_DANAAdam2026 (Huella de Inundación DANA Adam oct. 2026)",
        "license": "CC BY 4.0",
        "min_bytes": 20_000,
    },
    {
        "key": "icv_dana_adam_2026_calados",
        "filename": "icv_dana_adam_2026_calados.gpkg",
        "url": (
            "https://terramapas.icv.gva.es/2702_DANAAdam2026"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:ZonasInundadas.AlturaAgua.SGRT"
            "&outputformat=gpkg"
        ),
        "fallback_url": (
            "https://terramapas.icv.gva.es/2702_DANAAdam2026"
            "?service=WFS&version=2.0.0&request=GetFeature"
            "&typeNames=ms:ZonasInundadas.AlturaAgua.SGRT"
            "&outputFormat=application/json;%20subtype=geojson"
        ),
        "source": "ICV / SGRT - Puntos de altura de lámina de agua DANA Adam oct. 2026",
        "license": "CC BY 4.0",
        "min_bytes": 2_000,
        "optional": True,
    },
    {
        "key": "ine_adrh_renta_03",
        "filename": "ine_adrh_renta_03.csv",
        "url": "https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/30833.csv",
        "source": "INE ADRH - Indicadores de renta media y mediana Alicante (Tabla 30833)",
        "license": "Reutilización INE (CC BY 4.0)",
        "min_bytes": 100_000,
    },
    {
        "key": "ine_adrh_demo_03",
        "filename": "ine_adrh_demo_03.csv",
        "url": "https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/30841.csv",
        "source": "INE ADRH - Indicadores demográficos por sección censal Alicante (Tabla 30841)",
        "license": "Reutilización INE (CC BY 4.0)",
        "min_bytes": 100_000,
    },
    {
        "key": "ine_adrh_renta_12",
        "filename": "ine_adrh_renta_12.csv",
        "url": "https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/30962.csv",
        "source": "INE ADRH - Indicadores de renta media y mediana Castellón (Tabla 30962)",
        "license": "Reutilización INE (CC BY 4.0)",
        "min_bytes": 50_000,
    },
    {
        "key": "ine_adrh_demo_12",
        "filename": "ine_adrh_demo_12.csv",
        "url": "https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/30970.csv",
        "source": "INE ADRH - Indicadores demográficos por sección censal Castellón (Tabla 30970)",
        "license": "Reutilización INE (CC BY 4.0)",
        "min_bytes": 50_000,
    },
    {
        "key": "ine_adrh_renta_46",
        "filename": "ine_adrh_renta_46.csv",
        "url": "https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/31250.csv",
        "source": "INE ADRH - Indicadores de renta media y mediana Valencia (Tabla 31250)",
        "license": "Reutilización INE (CC BY 4.0)",
        "min_bytes": 150_000,
    },
    {
        "key": "ine_adrh_demo_46",
        "filename": "ine_adrh_demo_46.csv",
        "url": "https://www.ine.es/jaxiT3/files/t/es/csv_bdsc/31258.csv",
        "source": "INE ADRH - Indicadores demográficos por sección censal Valencia (Tabla 31258)",
        "license": "Reutilización INE (CC BY 4.0)",
        "min_bytes": 150_000,
    },
]

VENDOR_TARGETS = [
    {
        "filename": "maplibre-gl.js",
        "url": "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js",
        "min_bytes": 500_000,
    },
    {
        "filename": "maplibre-gl.css",
        "url": "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css",
        "min_bytes": 30_000,
    },
]


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 256), b""):
            h.update(chunk)
    return h.hexdigest()


def download_stream(url: str, dest: pathlib.Path, min_bytes: int = 1000, timeout: int = 180) -> dict[str, Any]:
    if dest.exists() and dest.stat().st_size >= min_bytes:
        print(f"  [CACHE OK] {dest.name} ({dest.stat().st_size / 1e6:.2f} MB)")
        return {
            "path": str(dest.name),
            "bytes": dest.stat().st_size,
            "sha256": sha256_file(dest),
            "cached": True,
        }

    tmp = dest.with_suffix(dest.suffix + ".part")
    last_err: Exception | None = None
    for attempt in range(1, 4):
        try:
            t0 = time.time()
            with requests.get(url, headers=HEADERS, stream=True, timeout=timeout, verify=False) as resp:
                resp.raise_for_status()
                total = 0
                with tmp.open("wb") as out:
                    for chunk in resp.iter_content(chunk_size=1024 * 256):
                        if chunk:
                            out.write(chunk)
                            total += len(chunk)
            if total < min_bytes:
                snippet = tmp.read_text(encoding="utf-8", errors="replace")[:300]
                raise RuntimeError(f"Archivo demasiado pequeño ({total} B < {min_bytes} B): {snippet}")
            tmp.replace(dest)
            dt = time.time() - t0
            print(f"  [OK] {dest.name}: {total / 1e6:.2f} MB en {dt:.1f}s")
            return {
                "path": str(dest.name),
                "bytes": total,
                "sha256": sha256_file(dest),
                "cached": False,
            }
        except Exception as exc:
            last_err = exc
            print(f"  [RETRY {attempt}/3] {dest.name}: {exc}")
            time.sleep(2 * attempt)
    raise RuntimeError(f"Fallo descargando {url}: {last_err}")


def fetch_patricova_geomorfologica_focal() -> dict[str, Any]:
    """Descarga Peligrosidad Geomorfológica (Layer 10 ArcGIS REST ICV) sobre el eje La Safor - La Marina Alta."""
    dest = RAW_DIR / "icv_patricova_geomorfologica_eje.geojson"
    if dest.exists() and dest.stat().st_size > 2_000:
        print(f"  [CACHE OK] {dest.name} ({dest.stat().st_size / 1e3:.1f} KB)")
        return {"path": dest.name, "bytes": dest.stat().st_size, "sha256": sha256_file(dest)}

    # BBox Eje Oliva - Pego - Els Poblets - Dénia - Jávea en WGS84 -> pedimos en 4326 y reproyectamos a 25830 en ETL
    url = "https://carto.icv.gva.es/arcgis/rest/services/tm_infraestructuras/ordenacion_territorial/MapServer/10/query"
    params = {
        "where": "1=1",
        "geometry": "-0.26,38.71,0.27,38.98",
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "outFields": "*",
        "returnGeometry": "true",
        "outSR": "4326",
        "f": "geojson",
    }
    try:
        resp = requests.get(url, params=params, headers=HEADERS, timeout=90, verify=False)
        resp.raise_for_status()
        data = resp.json()
        feats = data.get("features", [])
        dest.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        print(f"  [OK] {dest.name}: {len(feats)} polígonos geomorfológicos ({dest.stat().st_size / 1e3:.1f} KB)")
        return {"path": dest.name, "bytes": dest.stat().st_size, "features": len(feats), "sha256": sha256_file(dest)}
    except Exception as exc:
        print(f"  [WARN] Capa geomorfológica REST opcional no disponible ({exc}); se usará IVR.Inundacion.")
        return {"path": None, "error": str(exc)}


def _decode_png_rgb(png_bytes: bytes) -> tuple[int, int, bytearray]:
    """Decodificador PNG 8-bit RGB/RGBA puro en Python (sin dependencias externas) para teselas Terrarium DEM."""
    assert png_bytes[:8] == b"\x89PNG\r\n\x1a\n", "No es un PNG válido"
    pos = 8
    width = height = bit_depth = color_type = 0
    idat_chunks: list[bytes] = []
    while pos < len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        ctype = png_bytes[pos + 4 : pos + 8]
        cdata = png_bytes[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, bit_depth, color_type, _, _, _ = struct.unpack(">IIBBBBB", cdata)
        elif ctype == b"IDAT":
            idat_chunks.append(cdata)
        elif ctype == b"IEND":
            break
    if bit_depth != 8 or color_type not in (2, 6):
        raise ValueError(f"Formato PNG no soportado: bit_depth={bit_depth}, color_type={color_type}")
    bpp = 3 if color_type == 2 else 4
    stride = width * bpp
    raw = zlib.decompress(b"".join(idat_chunks))
    out = bytearray(height * stride)
    in_pos = 0
    for y in range(height):
        flt = raw[in_pos]
        in_pos += 1
        row_start = y * stride
        for x in range(stride):
            val = raw[in_pos]
            in_pos += 1
            a = out[row_start + x - bpp] if x >= bpp else 0
            b = out[row_start - stride + x] if y > 0 else 0
            c = out[row_start - stride + x - bpp] if (y > 0 and x >= bpp) else 0
            if flt == 0:
                recon = val
            elif flt == 1:
                recon = (val + a) & 0xFF
            elif flt == 2:
                recon = (val + b) & 0xFF
            elif flt == 3:
                recon = (val + ((a + b) >> 1)) & 0xFF
            elif flt == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                recon = (val + pr) & 0xFF
            else:
                raise ValueError(f"Filtro PNG desconocido: {flt}")
            out[row_start + x] = recon
    return width, height, out if bpp == 3 else bytearray(b for i, b in enumerate(out) if i % 4 != 3)


def _lonlat_to_tile_px(lon: float, lat: float, z: int) -> tuple[int, int, int, int]:
    n = 1 << z
    xf = (lon + 180.0) / 360.0 * n
    lat_rad = math.radians(lat)
    yf = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    tx, ty = int(math.floor(xf)), int(math.floor(yf))
    px = min(255, max(0, int((xf - tx) * 256)))
    py = min(255, max(0, int((yf - ty) * 256)))
    return tx, ty, px, py


def fetch_real_dem_grid(nx: int = 64, ny: int = 48, zoom: int = 11) -> dict[str, Any]:
    """
    Muestrea cotas ortométricas reales desde teselas públicas AWS Terrain Tiles (Mapzen Terrarium DEM:
    SRTM/Copernicus/GMTED, licencia abierta) sobre el anfiteatro La Safor - La Marina Alta.
    Descarga únicamente 2–4 teselas PNG (~100 KB total) sin límites de tasa.
    """
    dest = RAW_DIR / "dem_copernicus_safor_marina_alta.json"
    if dest.exists() and dest.stat().st_size > 15_000:
        print(f"  [CACHE OK] {dest.name} ({dest.stat().st_size / 1e3:.1f} KB)")
        return {"path": dest.name, "bytes": dest.stat().st_size, "sha256": sha256_file(dest)}

    lon_min, lon_max = -0.22, 0.25
    lat_min, lat_max = 38.73, 38.96
    lons = [round(lon_min + i * (lon_max - lon_min) / (nx - 1), 5) for i in range(nx)]
    lats = [round(lat_min + j * (lat_max - lat_min) / (ny - 1), 5) for j in range(ny)]

    needed_tiles: set[tuple[int, int]] = set()
    for lat in lats:
        for lon in lons:
            tx, ty, _, _ = _lonlat_to_tile_px(lon, lat, zoom)
            needed_tiles.add((tx, ty))

    tile_cache: dict[tuple[int, int], tuple[int, int, bytearray]] = {}
    print(f"  Descargando {len(needed_tiles)} teselas Terrarium DEM (z={zoom}) para malla {nx}x{ny}...")
    for tx, ty in sorted(needed_tiles):
        url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png"
        resp = requests.get(url, headers=HEADERS, timeout=30)
        resp.raise_for_status()
        tile_cache[(tx, ty)] = _decode_png_rgb(resp.content)

    elevations: list[float] = []
    for lat in lats:
        for lon in lons:
            tx, ty, px, py = _lonlat_to_tile_px(lon, lat, zoom)
            w, _, rgb = tile_cache[(tx, ty)]
            idx = (py * w + px) * 3
            r, g, b = rgb[idx], rgb[idx + 1], rgb[idx + 2]
            elev = (r * 256.0 + g + b / 256.0) - 32768.0
            elevations.append(round(max(-2.0, elev), 1))

    payload = {
        "source": "AWS Open Data Elevation Tiles (Mapzen Terrarium DEM: SRTM / Copernicus / GMTED)",
        "license": "Open Data / Public Domain + CC BY",
        "crs": "EPSG:4326",
        "nx": nx,
        "ny": ny,
        "bbox": [lon_min, lat_min, lon_max, lat_max],
        "lons": lons,
        "lats": lats,
        "elevations_m": elevations,
    }
    dest.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"  [OK] {dest.name}: cota máx = {max(elevations):.1f} m, tamaño {dest.stat().st_size / 1e3:.1f} KB")
    return {"path": dest.name, "bytes": dest.stat().st_size, "max_elev_m": max(elevations), "sha256": sha256_file(dest)}


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    VENDOR_DIR.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, Any] = {
        "downloaded_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "datasets": {},
        "vendor": {},
    }

    print("=== 1. Descargando datasets oficiales (ICV, GVA Dades Obertes, INE) ===")
    for item in DOWNLOAD_TARGETS:
        dest = RAW_DIR / item["filename"]
        try:
            info = download_stream(item["url"], dest, min_bytes=item["min_bytes"])
            used_url = item["url"]
        except Exception as primary_err:
            fb_url = item.get("fallback_url")
            if fb_url:
                try:
                    print(f"  [FALLBACK] Probando formato alternativo GeoJSON para {dest.name} tras ({primary_err})...")
                    fb_dest = dest.with_suffix(".geojson") if ("json" in fb_url and dest.suffix == ".gpkg") else dest
                    info = download_stream(fb_url, fb_dest, min_bytes=item["min_bytes"])
                    used_url = fb_url
                except Exception as fb_err:
                    if item.get("optional"):
                        print(f"  [SKIP OPTIONAL] {item['key']} omitido ({fb_err})")
                        continue
                    raise
            elif item.get("optional"):
                print(f"  [SKIP OPTIONAL] {item['key']} omitido ({primary_err})")
                continue
            else:
                raise
        manifest["datasets"][item["key"]] = {
            **info,
            "source": item["source"],
            "license": item["license"],
            "url": used_url,
        }

    print("\n=== 2. Descargando capa complementaria PATRICOVA Geomorfológica (Eje Focal) ===")
    manifest["datasets"]["icv_patricova_geomorfologica_eje"] = fetch_patricova_geomorfologica_focal()

    print("\n=== 3. Vendorizando MapLibre GL JS v4.7.1 en web/vendor/maplibre/ ===")
    for v in VENDOR_TARGETS:
        dest = VENDOR_DIR / v["filename"]
        manifest["vendor"][v["filename"]] = download_stream(v["url"], dest, min_bytes=v["min_bytes"])

    print("\n=== 4. Descargando malla de relieve MDT Terrarium/Copernicus (Eje La Safor - La Marina Alta) ===")
    manifest["datasets"]["copernicus_dem_eje"] = fetch_real_dem_grid(nx=64, ny=48, zoom=11)

    manifest_path = RAW_DIR / "raw_download_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n[COMPLETADO] Manifiesto de descargas guardado en {manifest_path}")


if __name__ == "__main__":
    main()
