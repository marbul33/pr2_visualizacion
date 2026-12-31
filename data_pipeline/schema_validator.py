"""Validador estricto del contrato de esquema y diccionario de datos auditado (PR2)."""
from __future__ import annotations

from typing import Any
import pandas as pd

REQUIRED_ANALYTICAL_COLUMNS: dict[str, dict[str, Any]] = {
    # DIM (Dimensiones territoriales y estructurales nativas)
    "id_unidad": {"role": "DIM", "nature": "VERIFICADO", "nullable": False},
    "cod_ine_mun": {"role": "DIM", "nature": "VERIFICADO", "nullable": False},
    "municipio": {"role": "DIM", "nature": "VERIFICADO", "nullable": False},
    "comarca": {"role": "DIM", "nature": "VERIFICADO", "nullable": False},
    "eje_focal": {"role": "DIM", "nature": "VERIFICADO", "nullable": False},
    "cuenca_sector": {"role": "DIM", "nature": "VERIFICADO", "nullable": False},
    # HECHO-BRUTO (Observaciones censales y de renta nativas INE ADRH sin cruce espacial)
    "pob_total_hab": {"role": "HECHO-BRUTO", "nature": "VERIFICADO", "min": 0},
    "pct_pob_65_mas": {"role": "HECHO-BRUTO", "nature": "VERIFICADO", "min": 0.0, "max": 100.0},
    "pct_hogares_unipersonales": {"role": "HECHO-BRUTO", "nature": "VERIFICADO", "min": 0.0, "max": 100.0},
    "edad_media_anos": {"role": "HECHO-BRUTO", "nature": "VERIFICADO", "min": 15.0, "max": 90.0},
    "renta_media_hogar_eur": {"role": "HECHO-BRUTO", "nature": "VERIFICADO_O_IMPUTADO", "min": 8000.0, "max": 250000.0},
    # HECHO-DERIVADO (Geoprocesamiento métrico EPSG:25830 e ingeniería multivariable)
    "pob_65_mas_hab": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0},
    "indice_fragilidad_unipersonal_65": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0, "max": 100.0},
    "sup_unidad_ha": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.01},
    "densidad_hab_km2": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0},
    "sup_patricova_ha": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0},
    "sup_patricova_alta_ha": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0},
    "sup_patricova_geomorf_ha": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0},
    "sup_dana_2024_ha": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0},
    "sup_dana_adam_2026_ha": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0},
    "sup_huella_acum_2022_2026_ha": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0},
    "sup_discordancia_ha": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0},
    "tasa_discordancia_cartografica_pct": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0, "max": 100.0},
    "pct_unidad_inundada_obs": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0, "max": 100.0},
    "pct_cobertura_patricova": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": 0.0, "max": 100.0},
    "precip_max_episodio_mm": {"role": "HECHO-DERIVADO", "nature": "ESTIMADO_PROXY", "min": 0.0, "max": 1500.0},
    "pob_expuesta_estimada_hab": {"role": "HECHO-DERIVADO", "nature": "ESTIMADO_PROXY", "min": 0},
    "ratio_presion_estacional": {"role": "HECHO-DERIVADO", "nature": "ESTIMADO_PROXY", "min": 1.0, "max": 5.0},
    "pob_potencial_otono_hab": {"role": "HECHO-DERIVADO", "nature": "ESTIMADO_PROXY", "min": 0},
    "indice_ivsi": {"role": "HECHO-DERIVADO", "nature": "ESTIMADO_PROXY", "min": 0.0, "max": 100.0},
    "altitud_media_m": {"role": "HECHO-DERIVADO", "nature": "VERIFICADO", "min": -5.0, "max": 2000.0},
    # TRAZABILIDAD
    "imputado_flag": {"role": "TRAZABILIDAD", "nature": "METADATO_CALIDAD", "nullable": False},
    "metodo_imputacion": {"role": "TRAZABILIDAD", "nature": "METADATO_CALIDAD", "nullable": False},
    "origen_dato": {"role": "TRAZABILIDAD", "nature": "METADATO_CALIDAD", "nullable": False},
}

VALID_IMPUTATION_METHODS = {
    "NINGUNO",
    "MEDIANA_ESPACIAL_MUNICIPAL",
    "MEDIANA_COMARCAL",
    "MEDIANA_PROVINCIAL",
    "SINTETICO_MOCK_PR2",
}

VALID_DATA_ORIGINS = {"OFICIAL_CONSOLIDADO", "MOCK"}


def validate_analytical_dataframe(df: pd.DataFrame, layer_name: str) -> dict[str, Any]:
    """Valida columnas, ausencia de NaN silenciosos, cotas físicas y coherencia de imputado_flag."""
    errors: list[str] = []

    missing_cols = [c for c in REQUIRED_ANALYTICAL_COLUMNS if c not in df.columns]
    if missing_cols:
        errors.append(f"[{layer_name}] Faltan columnas obligatorias del diccionario: {missing_cols}")
        raise ValueError("\n".join(errors))

    if df.empty:
        raise ValueError(f"[{layer_name}] El dataset está vacío.")

    if df["id_unidad"].duplicated().any():
        dups = df.loc[df["id_unidad"].duplicated(), "id_unidad"].tolist()[:5]
        errors.append(f"[{layer_name}] Claves primarias id_unidad duplicadas: {dups}")

    for col, spec in REQUIRED_ANALYTICAL_COLUMNS.items():
        null_count = int(df[col].isna().sum())
        if null_count > 0:
            errors.append(f"[{layer_name}] Columna '{col}' contiene {null_count} valores nulos no imputados.")
            continue
        if "min" in spec:
            below = int((df[col] < spec["min"] - 1e-6).sum())
            if below > 0:
                min_val = df[col].min()
                errors.append(f"[{layer_name}] Columna '{col}' tiene {below} valores < {spec['min']} (min={min_val}).")
        if "max" in spec:
            above = int((df[col] > spec["max"] + 1e-6).sum())
            if above > 0:
                max_val = df[col].max()
                errors.append(f"[{layer_name}] Columna '{col}' tiene {above} valores > {spec['max']} (max={max_val}).")

    bad_imp_true = df[(df["imputado_flag"] == True) & (df["metodo_imputacion"] == "NINGUNO")]  # noqa: E712
    if not bad_imp_true.empty:
        errors.append(f"[{layer_name}] {len(bad_imp_true)} filas con imputado_flag=True pero metodo_imputacion='NINGUNO'.")

    bad_imp_false = df[(df["imputado_flag"] == False) & (df["metodo_imputacion"] != "NINGUNO")]  # noqa: E712
    if not bad_imp_false.empty:
        errors.append(f"[{layer_name}] {len(bad_imp_false)} filas con imputado_flag=False pero método != 'NINGUNO'.")

    invalid_methods = set(df["metodo_imputacion"].unique()) - VALID_IMPUTATION_METHODS
    if invalid_methods:
        errors.append(f"[{layer_name}] Métodos de imputación fuera de catálogo: {invalid_methods}")

    invalid_origins = set(df["origen_dato"].unique()) - VALID_DATA_ORIGINS
    if invalid_origins:
        errors.append(f"[{layer_name}] Orígenes de dato fuera de catálogo: {invalid_origins}")

    # Tolerancia de 0.02 ha por redondeo a 2 decimales tras el recorte con np.minimum en spatial_etl.py.
    bad_disc = df[df["sup_discordancia_ha"] > df["sup_huella_acum_2022_2026_ha"] + 0.02]
    if not bad_disc.empty:
        errors.append(f"[{layer_name}] {len(bad_disc)} unidades con sup_discordancia_ha > sup_huella_acum_2022_2026_ha.")

    if errors:
        raise ValueError("\n".join(errors))

    imputed_count = int(df["imputado_flag"].sum())
    return {
        "layer": layer_name,
        "rows": int(len(df)),
        "imputed_rows": imputed_count,
        "imputed_pct": round(100.0 * imputed_count / len(df), 2),
        "origins": df["origen_dato"].value_counts().to_dict(),
        "status": "PASSED",
    }
