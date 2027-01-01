# Cartografía del Riesgo frente a la Vulnerabilidad Real

**Auditoría multiescala de PATRICOVA frente a las DANAs recientes (octubre de 2024 y DANA Adam de octubre de 2026) y exposición sociodemográfica en la Comunitat Valenciana y el eje La Safor – La Marina Alta (*Oliva, Pego, Els Poblets y Jávea/Xàbia*)**

**Autor:** Marius Bulat Simon  
**Práctica:** PR2 — Proyecto de Visualización de Datos (continuidad de la PR1)  
**Visualización interactiva pública (sin registro):** [https://marbul33.github.io/pr2_visualizacion/](https://marbul33.github.io/pr2_visualizacion/)  
**Repositorio:** [https://github.com/marbul33/pr2_visualizacion](https://github.com/marbul33/pr2_visualizacion)

---

## 1. Resumen del proyecto

Este proyecto analiza de forma empírica y reproducible la distancia entre la **peligrosidad de inundación planificada** (**PATRICOVA**) y la **inundación real observada** en los dos episodios convectivos extremos recientes que han afectado a la Comunitat Valenciana:

- **DANA del 29 de octubre de 2024** (*Río Magro, Rambla del Poyo, Saleta y l'Horta Sud / Ribera*).
- **DANA Adam del 18–19 de octubre de 2026** (*corredor litoral La Safor – La Marina Alta: Oliva, Pego, Els Poblets y Jávea/Xàbia*).

Sobre esta capa física se cruza información sociodemográfica y económica por **sección censal (`CUSEC`)** procedente del **INE (ADRH)** y se construye una aplicación web editorial con tres vistas sincronizadas:

1. **Narrativa guiada (*scrollytelling*) y visor cartográfico 2D/2.5D** en `MapLibre GL JS`, con modo **Vista libre** que habilita pop-ups clicables por municipio, sección censal y estación pluviométrica, capa opcional de **límites municipales**, buscador territorial local y **comparador temporal** activable/desactivable.
2. **Maqueta 3D sombreada de relieve topográfico** basada en un modelo digital de elevaciones real (*Terrarium / Copernicus DEM*) sobre el anfiteatro orográfico *Vall d'Ebo – Serra de Segària – Montgó (753 m)*, con superposición activable de la huella **DANA Adam 2026** y soporte de modo claro/oscuro y paleta para daltonismo.
3. **Panel de preguntas clave (`P1–P4`) y tabla accesible completa** navegable por teclado, con contraste reforzado, conmutador de paleta segura para daltonismo y etiquetas explícitas que distinguen entre **hechos verificados**, **estimaciones/proxies** y **limitaciones metodológicas**.

---

## 2. Principales hallazgos (datos oficiales consolidados)

Todos los cálculos de superficie, intersección (`overlay`), diferencia geométrica y distancias se ejecutan estrictamente en proyección métrica **`EPSG:25830` (ETRS89 / UTM 30N)**; la reproyección a `EPSG:4326` se realiza exclusivamente al exportar las capas web.

| Pregunta | Hallazgo principal | Tipo de evidencia | Limitación explícita |
| :--- | :--- | :--- | :--- |
| **P1 · Discordancia cartográfica (`TDC`)** | En la **DANA 2024** (`42.550,2 ha` verificadas ICV), un **16,5 %** (`7.031,9 ha`) inundó terreno fuera de la envolvente oficial PATRICOVA. En la **DANA Adam 2026** (`1.022,8 ha` cartografiadas en el corredor Girona–Gallinera–Bullent), el **3,3 %** (`33,3 ha`) rebasó PATRICOVA, alcanzando hasta el 46–100 % en secciones urbanas concretas de Oliva (`822,44 ha` afectadas totales) y afectando también a Els Poblets (`66,44 ha`) y Pego (`23,31 ha`). | `VERIFICADO` | La huella fluvial WFS `2702_DANAAdam2026` no recoge anegamientos pluviales efímeros en Jávea/Xàbia pese a sus `429 mm` y más de 140 rescates. |
| **P2 · Asimetría socioeconómica (Renta vs. Riesgo)** | Se confirma una distribución **bimodal** en el corredor: los sectores interiores y tradicionales (Pego y casco bajo de Oliva) presentan rentas medias por hogar más modestas bajo alta peligrosidad, mientras en el litoral turístico (Jávea/Xàbia y frente marítimo) rentas superiores ocupan antiguos saladares y abanicos aluviales. | `VERIFICADO` (ADRH) + `ESTIMADO_PROXY` (IVSI) | Efecto MAUP / falacia ecológica a escala de sección censal. |
| **P3 · Islas de vulnerabilidad crítica (`IVSI`)** | El cruce multivariable en `DuckDB` identifica las secciones prioritarias para protocolos 112 GVA / ES-Alert, encabezadas por **Oliva (`4618104001`, IVSI `100,0`)** y **Els Poblets (`0390101001`, IVSI `92,8`)**, donde convergen envejecimiento (`≥ 65 años`), hogares unipersonales y afectación en cuenca corta. | `VERIFICADO` (INE) + `ESTIMADO_PROXY` (IVSI) | El INE no publica la cota de planta habitada (planta baja vs. pisos altos). |
| **P4 · Presión estacional otoñal** | En los 4 municipios focales, la estimación dasimétrica por padrón sitúa en **21.050 hab.** la población expuesta, mientras la carga residencial potencial en la ventana crítica otoñal (septiembre–noviembre) asciende a **32.712 personas potenciales (+55,4 %)**. | `ESTIMADO_PROXY` | Estimación paramétrica; requeriría datos agregados de telefonía móvil para ocupación horaria exacta. |

---

## 3. Evolución metodológica respecto a la PR1 y al prototipo previo en R

En [`docs/pr1_fixes.md`](./docs/pr1_fixes.md) se documenta de forma detallada cómo esta segunda parte corrige las debilidades evaluadas en la PR1 y supera el prototipo exploratorio anterior en R (`leaflet` + `sf`):

- **Objetivos operacionales y falsables:** cada pregunta `P1–P4` está vinculada a métricas reproducibles y separa hechos verificados de modelos proxy y limitaciones.
- **Diccionario de datos saneado:** diferenciación estricta entre `DIM`, `HECHO-BRUTO`, `HECHO-DERIVADO` y metadatos de trazabilidad (`imputado_flag`, `metodo_imputacion`, `origen_dato`), validados automáticamente en [`data_pipeline/schema_validator.py`](./data_pipeline/schema_validator.py) (detalle completo en [`data_pipeline/data_dictionary_audit.md`](./data_pipeline/data_dictionary_audit.md)).
- **Sin `drop_na()` silencioso:** los registros con secreto estadístico en el INE ADRH se imputan jerárquicamente por mediana municipal/comarcal dejando constancia explícita.
- **Superación del mapa plano:** portada editorial y *scrollytelling* activo por defecto con tablas Top-N, modo *Vista libre* con pop-ups clicables y límites municipales, maqueta 3D con relieve real, paletas seguras para daltonismo y navegación por teclado.

---

## 4. Fuentes de datos oficiales

| Fuente | Organismo | Contenido utilizado | Licencia |
| :--- | :--- | :--- | :--- |
| `0105_Delimitaciones` (WFS) | Institut Cartogràfic Valencià (ICV) | Límites municipales de la Comunitat Valenciana (542 municipios) | CC BY 4.0 |
| `ca_seccion_censal_20261205.geojson` | GVA Dades Obertes | Seccionado censal oficial CV (3.515 secciones) | CC BY 4.0 |
| `0701_InfraestructuraVerde` (WFS) + REST | ICV / IDEV | PATRICOVA: Peligrosidad por Inundación (8.415 polígonos + capa geomorfológica) | CC BY 4.0 |
| `2702_DANA2024` (WFS) | ICV / Copernicus EMSR773 | Huella oficial de inundación de la DANA 29/10/2024 | CC BY 4.0 |
| `2702_DANAAdam2026` (WFS) | ICV / SGRT GVA | Huella oficial y puntos de calado de la DANA Adam (18–19/10/2026) | CC BY 4.0 |
| ADRH 2024 (Tablas `30833/30841`, `30962/30970`, `31250/31258`) | Instituto Nacional de Estadística (INE) | Renta neta media por hogar, población, `≥ 65 años`, hogares unipersonales y edad media por `CUSEC` | Reutilización pública / CC BY 4.0 |
| Registros pluviométricos de episodio | AEMET OpenData / AVAMET | Acumulados 24 h e intensidades máximas 1 h (2022, oct. 2024 y oct. 2026) | Acceso público |
| Elevation Tiles (Terrarium DEM) | AWS Open Data (SRTM / Copernicus / GMTED) | Malla topográfica `64×48` del anfiteatro La Safor – La Marina Alta | Datos abiertos |

---

## 5. Ejecución local y reproducibilidad

### Abrir la aplicación web en local
La aplicación en `web/` es completamente estática (no requiere Node.js ni paso de compilación):

```bash
python -m http.server 8080 --directory web
```

Accede después a `http://127.0.0.1:8080/`.

### Reproducir el pipeline ETL en Python (`EPSG:25830` → `EPSG:4326`)

```bash
# 1. Crear entorno e instalar dependencias
uv venv .venv
uv pip install --python .venv/Scripts/python.exe -r data_pipeline/requirements.txt

# 2. Descargar las capas oficiales (ICV, GVA, INE y DEM)
.venv/Scripts/python.exe data_pipeline/download_official_data.py

# 3. Ejecutar geoprocesamiento métrico, validación de esquema y exportación web
.venv/Scripts/python.exe data_pipeline/run_pipeline.py --mode real

# 4. Comprobar integridad de los datos y rutas relativas
.venv/Scripts/python.exe data_pipeline/verify_closure.py --strict
```

---

## 6. Estructura del repositorio

```text
.
├── .github/workflows/deploy.yml         # Validación y despliegue automático en GitHub Pages (rama main)
├── data_pipeline/                       # ETL geoespacial modular en Python (GeoPandas, Shapely, DuckDB)
│   ├── config.py
│   ├── download_official_data.py
│   ├── spatial_etl.py
│   ├── schema_validator.py
│   ├── run_pipeline.py
│   ├── verify_closure.py
│   ├── export_cv_border.py
│   ├── smoke_test.py
│   ├── data_dictionary_audit.md         # Diccionario de datos auditado (DIM / HECHO-BRUTO / HECHO-DERIVADO)
│   └── requirements.txt
├── docs/
│   └── pr1_fixes.md                     # Auditoría PR1 → PR2 y comparativa frente al prototipo R
├── web/                                 # Aplicación web estática (HTML/CSS/ES Modules + datos consolidados)
│   ├── .nojekyll
│   ├── index.html
│   ├── css/styles.css
│   ├── js/                              # config.js, map_engine.js, relief_3d.js, scrollytelling.js, app.js
│   ├── vendor/maplibre/                 # MapLibre GL JS v4.7.1 vendorizado en local
│   └── data/                            # Capas GeoJSON/JSON optimizadas (< 4 MB total)
├── LICENSE
└── README.md
```

---

## 7. Licencia

El código fuente del pipeline y de la aplicación web se distribuye bajo licencia **MIT** (ver [`LICENSE`](./LICENSE)). Los conjuntos de datos cartográficos y estadísticos pertenecen a sus respectivos organismos públicos bajo licencias abiertas (**CC BY 4.0** / reutilización de información del sector público).
