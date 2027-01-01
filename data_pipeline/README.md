# Pipeline ETL Geoespacial y Auditoría de Esquema (`data_pipeline/`)

Este módulo implementa el flujo reproducible de adquisición, validación topológica, álgebra espacial métrica en **`EPSG:25830` (ETRS89 / UTM Zona 30N)**, agregación analítica en **DuckDB** y exportación ligera en **`EPSG:4326`** hacia `web/data/` para despliegue estático en **GitHub Pages** y ejecución local.

---

## 1. Arquitectura Modular

| Script / Archivo | Responsabilidad |
| :--- | :--- |
| `config.py` | Constantes geodésicas (`EPSG:25830` → `EPSG:4326`), tolerancias topológicas, ámbito focal (`Oliva`, `Pego`, `Els Poblets`, `Jávea/Xàbia`) y registros pluviométricos verificados AEMET/AVAMET. |
| `download_official_data.py` | Descarga automatizada con verificación SHA-256 desde nodos oficiales: **ICV WFS** (`ICV.Municipios`, `IVR.Inundacion` PATRICOVA, `2702_DANA2024`, `2702_DANAAdam2026`), **GVA Dades Obertes** (`ca_seccion_censal_20261205.geojson`), **INE ADRH** (Tablas `30833/30841`, `30962/30970`, `31250/31258`) y **Copernicus DEM** (malla 3D). |
| `spatial_etl.py` | Reparación geométrica (`shapely.make_valid`), filtrado de *slivers* (`< 25 m²`), intersección espacial métrica (`geopandas.overlay`), imputación espacial ante secreto estadístico (`imputado_flag`), consultas analíticas `DuckDB`, construcción de malla 3D con métricas codificadas y síntesis trazable de hallazgos (`hallazgos_clave.json`). |
| `schema_validator.py` | Contrato de validación contra `data_dictionary_audit.md` (`DIM`, `HECHO-BRUTO`, `HECHO-DERIVADO`, `TRAZABILIDAD`), cotas físicas y prohibición de `NaN` silenciosos. |
| `generate_seed_data.py` | Generador determinista etiquetado explícitamente como `origen_dato = "MOCK"` para tests unitarios de interfaz cuando no exista caché local. |
| `run_pipeline.py` | Punto de entrada CLI (`--mode real` por defecto, o `--mode mock`). |
| `verify_closure.py` | Gatekeeper de **Cierre de Datos Reales Pre-Vídeo** (`--strict`): falla con código `1` si detecta cualquier registro `MOCK` o `PENDIENTE_DATO_REAL`. |
| `smoke_test.py` | Batería integral de verificación: esquema de datos, peso de artefactos, cero rutas absolutas en `web/`, validación del guion de vídeo (240–360 s y pesos exactos) y prueba de servidor HTTP + consola limpia. |

---

## 2. Ejecución Paso a Paso

### 2.1. Crear entorno e instalar dependencias
```powershell
uv venv .venv
uv pip install --python .venv\Scripts\python.exe -r data_pipeline/requirements.txt
```
*(Alternativa estándar con `pip`: `python -m venv .venv` seguido de `.venv\Scripts\pip install -r data_pipeline/requirements.txt`).*

### 2.2. Descargar fuentes oficiales abiertas (ICV, GVA, INE, Copernicus DEM)
```powershell
.venv\Scripts\python.exe data_pipeline/download_official_data.py
```

### 2.3. Ejecutar el ETL Geoespacial en modo oficial consolidado (`--mode real`)
```powershell
.venv\Scripts\python.exe data_pipeline/run_pipeline.py --mode real
```

### 2.4. Verificar el cierre de datos reales y el *smoke test* antes de grabar el vídeo
```powershell
.venv\Scripts\python.exe data_pipeline/verify_closure.py --strict
.venv\Scripts\python.exe data_pipeline/smoke_test.py
```
*(En un clon limpio del repositorio donde `docs/video_script.md` no esté presente por `.gitignore`, añadir `--ci` al `smoke_test.py`).*

---

## 3. Checklist de Cierre de Datos Reales (Pre-Grabación de Vídeo)

- [x] **Cero `MOCK` en producción:** `verify_closure.py --strict` devuelve `[APROBADO]` (`0` entidades `MOCK`, `video_closure_ready: true`).
- [x] **Cálculo métrico verificado en `EPSG:25830`:** Todas las áreas (`_ha`), densidades (`hab/km²`) y tasas de discordancia (`TDC %`) proceden de geometrías proyectadas en UTM 30N saneadas con `shapely.make_valid()`.
- [x] **Imputación transparente:** Las secciones con secreto estadístico en renta ADRH conservan `imputado_flag = true` y `metodo_imputacion = "MEDIANA_ESPACIAL_MUNICIPAL"` (sin `drop_na()`).
- [x] **Separación epistemológica visible:** Hechos censales/cartográficos etiquetados como `VERIFICADO` y estimaciones dasimétricas/índices sintéticos (`pob_expuesta_estimada_hab`, `indice_ivsi`, `ratio_presion_estacional`) etiquetados como `ESTIMADO_PROXY`.
- [x] **Presupuesto de rendimiento GitHub Pages:** Artefactos en `web/data/` simplificados y cuantizados en `EPSG:4326` (6 decimales) para carga fluida sin servidor backend.
