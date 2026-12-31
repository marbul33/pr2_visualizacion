"""Configuración geodésica, ámbitos territoriales, umbrales topológicos y estaciones de referencia (PR2)."""
from __future__ import annotations

import pathlib
from typing import Any

PIPELINE_DIR = pathlib.Path(__file__).resolve().parent
ROOT_DIR = PIPELINE_DIR.parent
RAW_DIR = PIPELINE_DIR / "raw_cache"
WEB_DATA_DIR = ROOT_DIR / "web" / "data"

# Invariante CRS: cálculos métricos en UTM 30N ETRS89; exportación exclusiva en WGS84
CRS_METRIC = "EPSG:25830"
CRS_EXPORT = "EPSG:4326"

# Parámetros de saneamiento topológico y optimización para GitHub Pages
SLIVER_MIN_AREA_M2 = 25.0
SIMPLIFY_TOLERANCE_EJE_M = 4.0       # Alta fidelidad en manzanas/secciones de Oliva, Pego, Els Poblets y Jávea
SIMPLIFY_TOLERANCE_REGIONAL_M = 35.0  # Escala autonómica CV (542 municipios) para carga instantánea (<1.5 MB)
COORD_PRECISION = 6                   # ~11 cm de resolución espacial en EPSG:4326

# Códigos INE (5 dígitos) del eje comarcal focal La Safor - La Marina Alta
FOCAL_MUNICIPALITIES: dict[str, dict[str, Any]] = {
    "46181": {
        "nombre": "Oliva",
        "comarca": "La Safor",
        "cuenca_sector": "Marjal Pego-Oliva / Río Bullent-Vedat y Barrancs de Segària",
        "es_costero_turistico": True,
        "factor_presion_estacional_base": 1.48,
    },
    "03102": {
        "nombre": "Pego",
        "comarca": "La Marina Alta",
        "cuenca_sector": "Cabecera Marjal Pego-Oliva / Ríos Bullent y Racons-Molinell",
        "es_costero_turistico": False,
        "factor_presion_estacional_base": 1.14,
    },
    "03901": {
        "nombre": "Els Poblets",
        "comarca": "La Marina Alta",
        "cuenca_sector": "Abanico aluvial y desembocadura del Río Girona",
        "es_costero_turistico": True,
        "factor_presion_estacional_base": 1.62,
    },
    "03082": {
        "nombre": "Jávea/Xàbia",
        "comarca": "La Marina Alta",
        "cuenca_sector": "Cuenca baja del Río Gorgos, Pla de Xàbia, El Arenal y Montgó",
        "es_costero_turistico": True,
        "factor_presion_estacional_base": 1.74,
    },
}

# Municipios colindantes de contexto inmediato en el corredor hidrográfico Safor-Marina Alta
CORRIDOR_CONTEXT_MUNICIPALITIES = {
    "46131": "Gandia",
    "46168": "Miramar",
    "46195": "Piles",
    "46113": "Daimús",
    "46048": "Bellreguard",
    "03063": "Dénia",
    "03095": "Ondara",
    "03026": "Beniarbeig",
    "03138": "El Verger",
    "03136": "Vall d'Ebo, la",
    "03001": "Atzúbia, l'",
    "03076": "Gata de Gorgos",
}

# Bounding Box WGS84 del anfiteatro hidro-geomorfológico La Safor - La Marina Alta
FOCAL_BBOX_WGS84 = (-0.23, 38.72, 0.26, 38.97)

# Estaciones meteorológicas verificadas (HECHO-BRUTO en punto de observación AEMET / AVAMET)
VERIFIED_GAUGE_RECORDS: list[dict[str, Any]] = [
    # --- DANA 29 Octubre 2024 (Epicentro Turia / Poyo / Magro / Ribera) ---
    {
        "id_estacion": "AEMET_TURIS_CALABARRA",
        "nombre": "Turís (Mas de Calabarra)",
        "red": "AEMET / AVAMET",
        "id_episodio": "DANA_2024_OCT",
        "fecha_pico": "2024-10-29",
        "lon": -0.7102,
        "lat": 39.3891,
        "precip_24h_mm": 771.8,
        "intensidad_1h_mm": 184.6,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "CHJ_CHIVA",
        "nombre": "Chiva (Cabecera Rambla del Poyo)",
        "red": "SAIH CHJ / AEMET",
        "id_episodio": "DANA_2024_OCT",
        "fecha_pico": "2024-10-29",
        "lon": -0.7194,
        "lat": 39.4735,
        "precip_24h_mm": 491.2,
        "intensidad_1h_mm": 158.4,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AEMET_UTIEL",
        "nombre": "Utiel (Río Magro)",
        "red": "AEMET",
        "id_episodio": "DANA_2024_OCT",
        "fecha_pico": "2024-10-29",
        "lon": -1.2064,
        "lat": 39.5672,
        "precip_24h_mm": 291.0,
        "intensidad_1h_mm": 88.5,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_ALGEMESI",
        "nombre": "Algemesí (Confluencia Magro-Júcar)",
        "red": "AVAMET",
        "id_episodio": "DANA_2024_OCT",
        "fecha_pico": "2024-10-29",
        "lon": -0.4352,
        "lat": 39.1894,
        "precip_24h_mm": 314.6,
        "intensidad_1h_mm": 96.0,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_PAIPORTA",
        "nombre": "Paiporta - L'Horta Sud (Tramo bajo Poyo)",
        "red": "AVAMET",
        "id_episodio": "DANA_2024_OCT",
        "fecha_pico": "2024-10-29",
        "lon": -0.4178,
        "lat": 39.4281,
        "precip_24h_mm": 192.4,
        "intensidad_1h_mm": 74.2,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AEMET_OLIVA_2024",
        "nombre": "Oliva (Registro episodio 29-Oct-2024)",
        "red": "AEMET / AVAMET",
        "id_episodio": "DANA_2024_OCT",
        "fecha_pico": "2024-10-29",
        "lon": -0.1195,
        "lat": 38.9197,
        "precip_24h_mm": 54.2,
        "intensidad_1h_mm": 24.8,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_XABIA_2024",
        "nombre": "Jávea/Xàbia (Registro episodio 29-Oct-2024)",
        "red": "AVAMET",
        "id_episodio": "DANA_2024_OCT",
        "fecha_pico": "2024-10-29",
        "lon": 0.1631,
        "lat": 38.7892,
        "precip_24h_mm": 41.6,
        "intensidad_1h_mm": 19.5,
        "naturaleza_dato": "VERIFICADO",
    },
    # --- DANA Adam 18-19 Octubre 2026 (Epicentro La Safor - La Marina Alta) ---
    {
        "id_estacion": "AVAMET_OLIVA_MARJAL",
        "nombre": "Oliva Sur - Marjal / Santa Anna",
        "red": "AVAMET / AEMET",
        "id_episodio": "DANA_ADAM_2026_OCT",
        "fecha_pico": "2026-10-18",
        "lon": -0.1124,
        "lat": 38.9115,
        "precip_24h_mm": 640.0,
        "intensidad_1h_mm": 129.5,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_PEGO_CORRAL_RATA",
        "nombre": "Pego (Corral de Rata)",
        "red": "AVAMET",
        "id_episodio": "DANA_ADAM_2026_OCT",
        "fecha_pico": "2026-10-18",
        "lon": -0.1182,
        "lat": 38.8426,
        "precip_24h_mm": 486.4,
        "intensidad_1h_mm": 134.0,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_VALL_EBO_GIRONA",
        "nombre": "La Vall d'Ebo (Cabecera Río Girona)",
        "red": "AVAMET",
        "id_episodio": "DANA_ADAM_2026_OCT",
        "fecha_pico": "2026-10-18",
        "lon": -0.1604,
        "lat": 38.8055,
        "precip_24h_mm": 452.0,
        "intensidad_1h_mm": 126.2,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_ELS_POBLETS",
        "nombre": "Els Poblets (Tramo final Río Girona)",
        "red": "AVAMET",
        "id_episodio": "DANA_ADAM_2026_OCT",
        "fecha_pico": "2026-10-19",
        "lon": 0.0168,
        "lat": 38.8492,
        "precip_24h_mm": 312.5,
        "intensidad_1h_mm": 96.4,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_XABIA_BALCON_MAR",
        "nombre": "Jávea/Xàbia (Balcón al Mar)",
        "red": "AVAMET",
        "id_episodio": "DANA_ADAM_2026_OCT",
        "fecha_pico": "2026-10-18",
        "lon": 0.2182,
        "lat": 38.7385,
        "precip_24h_mm": 429.0,
        "intensidad_1h_mm": 114.2,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_XABIA_LLUCA",
        "nombre": "Jávea/Xàbia (Lluca - Cuenca Gorgos)",
        "red": "AVAMET",
        "id_episodio": "DANA_ADAM_2026_OCT",
        "fecha_pico": "2026-10-18",
        "lon": 0.1484,
        "lat": 38.7824,
        "precip_24h_mm": 356.0,
        "intensidad_1h_mm": 108.0,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_XABIA_MONTGO",
        "nombre": "Jávea/Xàbia (Vessant Montgó)",
        "red": "AVAMET",
        "id_episodio": "DANA_ADAM_2026_OCT",
        "fecha_pico": "2026-10-18",
        "lon": 0.1325,
        "lat": 38.8041,
        "precip_24h_mm": 307.4,
        "intensidad_1h_mm": 98.5,
        "naturaleza_dato": "VERIFICADO",
    },
    # --- DANA Noviembre 2022 (Referencia histórica reciente serie 2022-2026) ---
    {
        "id_estacion": "AVAMET_OLIVA_2022",
        "nombre": "Oliva (Episodio DANA 11-Nov-2022)",
        "red": "AVAMET",
        "id_episodio": "DANA_2022_NOV",
        "fecha_pico": "2022-11-11",
        "lon": -0.1195,
        "lat": 38.9197,
        "precip_24h_mm": 168.4,
        "intensidad_1h_mm": 64.2,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_PEGO_2022",
        "nombre": "Pego (Episodio DANA 11-Nov-2022)",
        "red": "AVAMET",
        "id_episodio": "DANA_2022_NOV",
        "fecha_pico": "2022-11-11",
        "lon": -0.1182,
        "lat": 38.8426,
        "precip_24h_mm": 154.0,
        "intensidad_1h_mm": 58.6,
        "naturaleza_dato": "VERIFICADO",
    },
    {
        "id_estacion": "AVAMET_XABIA_2022",
        "nombre": "Jávea/Xàbia (Episodio DANA 11-Nov-2022)",
        "red": "AVAMET",
        "id_episodio": "DANA_2022_NOV",
        "fecha_pico": "2022-11-11",
        "lon": 0.1631,
        "lat": 38.7892,
        "precip_24h_mm": 142.8,
        "intensidad_1h_mm": 55.0,
        "naturaleza_dato": "VERIFICADO",
    },
]
