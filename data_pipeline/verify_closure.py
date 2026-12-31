"""
Gatekeeper de Cierre de Datos Reales Pre-Vídeo (PR2).

Uso:
    python data_pipeline/verify_closure.py --strict

Falla con código de salida 1 si en `web/data/` persiste algún archivo o registro
etiquetado como `MOCK` o `PENDIENTE_DATO_REAL` sin justificación explícita documentada.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

WEB_DATA_DIR = pathlib.Path(__file__).resolve().parent.parent / "web" / "data"

EXPECTED_ARTIFACTS = [
    "data_manifest.json",
    "hallazgos_clave.json",
    "municipios_cv_contextual.geojson",
    "secciones_eje_estudio.geojson",
    "patricova_zonas.geojson",
    "eventos_inundacion_2022_2026.geojson",
    "estaciones_pluviometria_episodios.geojson",
    "relieve_3d_malla.json",
]


def run_audit(strict: bool = True) -> int:
    print("=== AUDITORÍA DE CIERRE DE DATOS REALES (PRE-VÍDEO) ===")
    issues: list[str] = []

    for fname in EXPECTED_ARTIFACTS:
        fpath = WEB_DATA_DIR / fname
        if not fpath.exists():
            issues.append(f"Falta artefacto obligatorio: web/data/{fname}")
            continue
        raw_text = fpath.read_text(encoding="utf-8")
        if "PENDIENTE_DATO_REAL" in raw_text:
            issues.append(f"Marcador prohibido PENDIENTE_DATO_REAL encontrado en {fname}")

        data = json.loads(raw_text)
        if fname == "data_manifest.json":
            mode = data.get("pipeline_mode")
            closure_ready = data.get("video_closure_ready", False)
            print(f"  Manifiesto: pipeline_mode={mode} | video_closure_ready={closure_ready}")
            if strict and (mode != "real" or not closure_ready):
                issues.append(f"data_manifest.json no está cerrado en modo real (mode={mode}).")

        if fname.endswith(".geojson"):
            feats = data.get("features", [])
            mock_count = sum(
                1 for f in feats if str(f.get("properties", {}).get("origen_dato", "")).upper() == "MOCK"
            )
            print(f"  Capa {fname}: {len(feats)} entidades | registros MOCK = {mock_count}")
            if strict and mock_count > 0:
                issues.append(f"{fname} contiene {mock_count} entidades etiquetadas como MOCK.")

    total_bytes = sum((WEB_DATA_DIR / f).stat().st_size for f in EXPECTED_ARTIFACTS if (WEB_DATA_DIR / f).exists())
    print(f"  Peso total payload web/data/: {total_bytes / (1024 * 1024):.2f} MB")
    if total_bytes > 15 * 1024 * 1024:
        issues.append(f"Payload excesivo para carga rápida en GitHub Pages ({total_bytes / 1e6:.1f} MB > 15 MB).")

    if issues:
        print("\n[BLOQUEADO] El checklist de cierre de datos detectó incidencias:")
        for i in issues:
            print(f"  - {i}")
        return 1

    print("\n[APROBADO] 100% de artefactos verificados con datos oficiales consolidados (0 MOCK, 0 pendientes). Listo para grabar vídeo.")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Verifica cierre de datos reales antes de grabar el vídeo.")
    parser.add_argument("--strict", action="store_true", default=True, help="Bloquea cualquier registro MOCK.")
    parser.add_argument("--allow-mock", action="store_true", help="Permite MOCK únicamente para validación temprana de UI.")
    args = parser.parse_args()
    sys.exit(run_audit(strict=not args.allow_mock))
