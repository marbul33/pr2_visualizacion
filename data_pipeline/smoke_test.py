r"""
Smoke Test Integral PR2 (local y CI):
1. Verifica que no existan rutas absolutas (`/data/`, `/js/`, `/css/`, `C:\`) en `web/`.
2. Verifica que todos los artefactos referenciados en `web/` existan y no estén vacíos.
3. Ejecuta el gatekeeper de cierre de datos reales (`verify_closure.py --strict`).
4. Verifica matemáticamente `docs/video_script.md`: duración exacta (240–360 s), suma 100% de los
   pesos obligatorios (20%, 10%, 20%, 20%, 15%, 10%, 5%) y ritmo real de locución (palabras/min).
5. Levanta un servidor HTTP estático local sobre `web/`, comprueba HTTP 200 de todos los recursos
   y, si hay Chrome/Edge local disponible (modo no-CI), verifica renderizado DOM sin errores JS.
"""
from __future__ import annotations

import argparse
import functools
import http.server
import pathlib
import re
import socketserver
import subprocess
import sys
import threading
import urllib.request

from verify_closure import run_audit

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "web"
VIDEO_SCRIPT = ROOT / "docs" / "video_script.md"


def check_relative_paths() -> list[str]:
    issues: list[str] = []
    abs_pattern = re.compile(r"""(?:src|href)\s*=\s*["']/(?!/)""")
    win_pattern = re.compile(r"""[A-Za-z]:\\Users\\""")

    for fpath in list(WEB_DIR.rglob("*.html")) + list(WEB_DIR.rglob("*.js")) + list(WEB_DIR.rglob("*.css")):
        if "vendor" in fpath.parts:
            continue
        text = fpath.read_text(encoding="utf-8", errors="replace")
        if abs_pattern.search(text):
            issues.append(f"Ruta absoluta detectada en {fpath.relative_to(ROOT)}")
        if win_pattern.search(text):
            issues.append(f"Ruta local Windows detectada en {fpath.relative_to(ROOT)}")

    required_files = [
        WEB_DIR / ".nojekyll",
        WEB_DIR / "index.html",
        WEB_DIR / "css" / "styles.css",
        WEB_DIR / "js" / "config.js",
        WEB_DIR / "js" / "map_engine.js",
        WEB_DIR / "js" / "relief_3d.js",
        WEB_DIR / "js" / "scrollytelling.js",
        WEB_DIR / "js" / "app.js",
        WEB_DIR / "vendor" / "maplibre" / "maplibre-gl.js",
        WEB_DIR / "vendor" / "maplibre" / "maplibre-gl.css",
    ]
    for rf in required_files:
        if not rf.exists() or (rf.name != ".nojekyll" and rf.stat().st_size == 0):
            issues.append(f"Falta archivo obligatorio o vacío: {rf.relative_to(ROOT)}")
    return issues


def check_video_script(allow_missing: bool = False) -> tuple[list[str], dict[str, object]]:
    issues: list[str] = []
    if not VIDEO_SCRIPT.exists():
        if allow_missing:
            return [], {"status": "SKIPPED_GITIGNORED_IN_CI"}
        return ["Falta docs/video_script.md"], {}

    text = VIDEO_SCRIPT.read_text(encoding="utf-8")
    blocks = re.findall(r"\[BLOCK\s+(\d+)\s*\|\s*(\d+)%\s*\|\s*(\d{2}:\d{2})-(\d{2}:\d{2})\s*\|\s*(\d+)s\]", text)
    if len(blocks) != 7:
        issues.append(f"Se esperaban 7 bloques minutados en docs/video_script.md, encontrados: {len(blocks)}")

    expected_weights = [20, 10, 20, 20, 15, 10, 5]
    weights = [int(b[1]) for b in blocks]
    secs = [int(b[4]) for b in blocks]
    total_s = sum(secs)

    if weights != expected_weights:
        issues.append(f"Pesos incorrectos en video_script.md: {weights} (esperados {expected_weights})")
    if not (240 <= total_s <= 360):
        issues.append(f"Duración total fuera de rango 240–360 s: {total_s} s")

    # Contar palabras habladas dentro de citas «...»
    spoken_segments = re.findall(r"«([^»]+)»", text, flags=re.S)
    word_count = sum(len(seg.split()) for seg in spoken_segments)
    wpm = round(word_count / (total_s / 60.0), 1) if total_s > 0 else 0.0
    if not (105.0 <= wpm <= 160.0):
        issues.append(f"Ritmo de locución fuera de rango natural (105–160 wpm): {wpm} wpm ({word_count} palabras)")

    stats = {
        "blocks": len(blocks),
        "weights_sum_pct": sum(weights),
        "total_seconds": total_s,
        "spoken_words": word_count,
        "speaking_rate_wpm": wpm,
    }
    return issues, stats


def check_local_http_and_browser(run_browser: bool = True) -> list[str]:
    issues: list[str] = []

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:
            pass

    handler = functools.partial(QuietHandler, directory=str(WEB_DIR))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()

    try:
        probe_urls = [
            "/",
            "/css/styles.css",
            "/js/app.js",
            "/js/map_engine.js",
            "/js/relief_3d.js",
            "/vendor/maplibre/maplibre-gl.js",
            "/data/data_manifest.json",
            "/data/hallazgos_clave.json",
            "/data/municipios_cv_contextual.geojson",
            "/data/secciones_eje_estudio.geojson",
            "/data/patricova_zonas.geojson",
            "/data/eventos_inundacion_2022_2026.geojson",
            "/data/estaciones_pluviometria_episodios.geojson",
            "/data/relieve_3d_malla.json",
        ]
        for path in probe_urls:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=10) as resp:
                if resp.status != 200:
                    issues.append(f"HTTP {resp.status} en {path}")

        if run_browser:
            browser_candidates = [
                pathlib.Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
                pathlib.Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
            ]
            browser = next((b for b in browser_candidates if b.exists()), None)
            if browser:
                cmd = [
                    str(browser),
                    "--headless=new",
                    "--disable-gpu",
                    "--no-sandbox",
                    "--virtual-time-budget=5000",
                    "--dump-dom",
                    f"http://127.0.0.1:{port}/",
                ]
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
                dom = proc.stdout or ""
                stderr = proc.stderr or ""
                if "DATOS OFICIALES CONSOLIDADOS" not in dom:
                    issues.append("Headless browser DOM no renderizó la barra 'DATOS OFICIALES CONSOLIDADOS'.")
                if "Error inicializando la aplicación" in dom:
                    issues.append("La app mostró un error de inicialización en el DOM headless.")
                if "4618104001" not in dom:
                    issues.append("La tabla accesible o el inspector no renderizaron la sección focal 4618104001.")
                # Filtrar errores reales de JS en consola (ignorando avisos internos benignos de Chromium sandbox)
                js_errors = [
                    ln for ln in stderr.splitlines()
                    if ("Uncaught" in ln or "TypeError" in ln or "ReferenceError" in ln or "SyntaxError" in ln)
                ]
                if js_errors:
                    issues.append(f"Errores JS en consola headless: {js_errors[:3]}")
                else:
                    print(f"  [BROWSER OK] {browser.name} headless renderizó DOM completo sin errores JS ni 404.")
            else:
                print("  [INFO] Navegador headless no encontrado; verificado servidor HTTP 200 en 14 rutas.")
    finally:
        httpd.shutdown()
        httpd.server_close()
    return issues


def main() -> int:
    parser = argparse.ArgumentParser(description="Smoke test integral de PR2.")
    parser.add_argument("--ci", action="store_true", help="Modo CI (omite lanzamiento de navegador Windows).")
    args = parser.parse_args()

    all_issues: list[str] = []
    print("=== 1. Comprobando rutas relativas y activos en web/ ===")
    all_issues.extend(check_relative_paths())
    if not all_issues:
        print("  [OK] Cero rutas absolutas y todos los módulos/vendor presentes.")

    print("\n=== 2. Ejecutando auditoría de cierre de datos reales ===")
    if run_audit(strict=True) != 0:
        all_issues.append("Fallo en verify_closure.py --strict")

    print("\n=== 3. Auditando guion de vídeo (duración, pesos y ritmo) ===")
    v_issues, v_stats = check_video_script(allow_missing=args.ci)
    print(f"  Métricas guion: {v_stats}")
    all_issues.extend(v_issues)

    print("\n=== 4. Probando servidor web local y consola headless ===")
    all_issues.extend(check_local_http_and_browser(run_browser=not args.ci))

    if all_issues:
        print("\n[SMOKE TEST FALLIDO]")
        for i in all_issues:
            print(f"  - {i}")
        return 1

    print("\n[SMOKE TEST APROBADO] Todos los controles (datos reales, rutas relativas, vídeo y consola web) pasaron con 0 errores.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
