# Cartografía del Riesgo frente a la Vulnerabilidad Real (PR2)

**PATRICOVA, DANAs 2022–2026 (DANA Oct. 2024 y DANA Adam Oct. 2026) y Exposición Sociodemográfica en la Comunitat Valenciana y el eje Oliva, Pego, Els Poblets y Jávea/Xàbia.**

**Autor:** Marius Bulat Simon · **Licencia:** MIT (código) / CC BY 4.0 (datos oficiales ICV, GVA, INE, Copernicus/Terrarium DEM)

---

## 1. Acceso Público (Sin Registro) y Despliegue en GitHub Pages

- **URL pública (GitHub Pages):** `https://<tu-usuario>.github.io/pr2_visualizacion/` *(se despliega automáticamente al hacer push a `main` mediante `.github/workflows/deploy.yml`, sirviendo el directorio `web/` sin paso de compilación y con rutas 100% relativas)*.
- **Sin registro ni claves API:** Todos los activos cartográficos, estadísticos y la librería `MapLibre GL JS v4.7.1` están empaquetados en `web/` con rutas relativas (`./data/...`, `./vendor/...`), funcionando de forma autónoma tanto en subrutas de GitHub Pages como en servidor web local.

---

## 2. Arranque en Servidor Web Local

No requiere Node.js ni compiladores para servir la aplicación web. Desde la raíz del repositorio:

```powershell
python -m http.server 8080 --directory web
```

Abre en el navegador: `http://127.0.0.1:8080/`

---

## 3. Reproducción del Pipeline Geoespacial (`data_pipeline/`)

El ETL completo en Python ejecuta saneamiento topológico (`shapely.make_valid`), álgebra espacial e intersecciones (`geopandas.overlay`) estrictamente en **`EPSG:25830` (ETRS89 / UTM 30N)**, agregación analítica en **DuckDB** y reproyección a **`EPSG:4326`** exclusivamente al exportar:

```powershell
# 1. Crear entorno e instalar dependencias geoespaciales
uv venv .venv
uv pip install --python .venv\Scripts\python.exe -r data_pipeline/requirements.txt

# 2. Descargar fuentes oficiales abiertas (ICV WFS, GVA Dades Obertes, INE ADRH, DEM Terrarium)
.venv\Scripts\python.exe data_pipeline/download_official_data.py

# 3. Ejecutar el ETL oficial consolidado hacia web/data/
.venv\Scripts\python.exe data_pipeline/run_pipeline.py --mode real

# 4. Verificar cierre de datos reales (0 MOCK) y smoke test completo
.venv\Scripts\python.exe data_pipeline/verify_closure.py --strict
.venv\Scripts\python.exe data_pipeline/smoke_test.py
```

---

## 4. Estructura del Repositorio y Entregables Obligatorios

```text
.
├── .github/workflows/deploy.yml         # Validación automática + despliegue a GitHub Pages
├── data_pipeline/
│   ├── config.py                        # Constantes EPSG:25830->4326, eje focal y estaciones AEMET/AVAMET
│   ├── download_official_data.py        # Descarga oficial reproducible (ICV, GVA, INE, DEM, MapLibre)
│   ├── spatial_etl.py                   # Geoprocesamiento métrico EPSG:25830 + DuckDB + malla 3D
│   ├── schema_validator.py              # Auditoría automática del diccionario de datos
│   ├── generate_seed_data.py            # Modo semilla sintético (MOCK) para tests unitarios UI
│   ├── run_pipeline.py                  # Orquestador CLI (--mode real | mock)
│   ├── verify_closure.py                # Gatekeeper pre-vídeo (bloquea MOCK / PENDIENTE_DATO_REAL)
│   ├── smoke_test.py                    # Verificación de rutas, consola local y duración del vídeo
│   ├── data_dictionary_audit.md         # Diccionario auditado (DIM, HECHO-BRUTO, HECHO-DERIVADO)
│   ├── requirements.txt
│   └── README.md
├── docs/
│   ├── pr1_fixes.md                     # Auditoría PR1 -> PR2 y superación del prototipo R legacy
│   └── video_script.md                  # Guion minutado exacto (300 s / 5:00) con pesos verificados
├── web/
│   ├── .nojekyll                        # Compatibilidad directa con GitHub Pages
│   ├── index.html                       # Narrativa scrollytelling por defecto + visor + escena 3D + tabla
│   ├── css/styles.css                   # WCAG AA/AAA + conmutador paleta daltonismo Cividis/Okabe-Ito
│   ├── js/                              # Módulos ES: config.js, map_engine.js, relief_3d.js, scrollytelling.js, app.js
│   ├── vendor/maplibre/                 # MapLibre GL JS v4.7.1 vendorizado en local
│   └── data/                            # GeoJSON/JSON oficiales consolidados (<4 MB total)
├── LICENSE
└── README.md
```

---

## 5. Checklist de Cierre de Datos Reales y Smoke Test Final

- [x] **Cero `MOCK` / `PENDIENTE_DATO_REAL`:** Auditado mediante `data_pipeline/verify_closure.py --strict` (`542` municipios CV y `136` secciones censales del corredor con `origen_dato: "OFICIAL_CONSOLIDADO"`).
- [x] **Cero rutas absolutas ni dependencias rotas:** Auditado por `data_pipeline/smoke_test.py` sobre `web/index.html`, `web/js/*.js` y `web/css/*.css`.
- [x] **Consola limpia en servidor local:** Verificado en navegador headless local contra `http://127.0.0.1` sin errores JS ni 404.
- [x] **Duración real del vídeo verificada:** `docs/video_script.md` suma exactamente **300 segundos (`05:00`)** con los pesos exactos (`20% / 10% / 20% / 20% / 15% / 10% / 5%`) y tasa de locución realista (`~125–140 palabras/min`).
