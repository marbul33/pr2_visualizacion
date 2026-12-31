"""Orquestador CLI del Pipeline Geoespacial PR2 (`--mode real` | `--mode mock`)."""
from __future__ import annotations

import argparse
import sys

from generate_seed_data import build_mock_pipeline_outputs
from spatial_etl import run_real_etl


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Ejecuta el pipeline geoespacial PR2 (EPSG:25830 -> EPSG:4326) hacia web/data/."
    )
    parser.add_argument(
        "--mode",
        choices=["real", "mock"],
        default="real",
        help="'real' procesa las capas oficiales en raw_cache/; 'mock' genera muestra sintética etiquetada MOCK.",
    )
    args = parser.parse_args()

    if args.mode == "real":
        run_real_etl()
    else:
        build_mock_pipeline_outputs()
        print("[AVISO] Generados artefactos en modo MOCK. Ejecute `--mode real` antes del cierre final.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
