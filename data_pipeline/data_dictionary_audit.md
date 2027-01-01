# Auditoría y Especificación del Diccionario de Datos (PR2)

Este documento constituye el contrato de esquema exigido por `data_pipeline/schema_validator.py`. Resuelve las ambigüedades detectadas en la evaluación de la PR1 separando estrictamente **Dimensiones (`DIM`)**, **Hechos en Bruto (`HECHO-BRUTO`)**, **Hechos Derivados (`HECHO-DERIVADO`)** y **Metadatos de Trazabilidad (`TRAZABILIDAD`)**, con unidades homogéneas explícitas y distinción entre observación verificada (`VERIFICADO`) y estimación/proxy (`ESTIMADO_PROXY`).

---

## 1. Reglas de Gobernanza del Esquema

1. **Invariante geodésico y umbrales de *slivers*:** Ninguna variable métrica (`_ha`, `_km2`, `_pct`) puede calcularse en coordenadas esféricas `EPSG:4326`. Todo cálculo geométrico se ejecuta en **`EPSG:25830` (ETRS89 / UTM Zona 30N)** sobre geometrías saneadas con `shapely.make_valid()` y filtradas con `SLIVER_MIN_AREA_M2 = 25.0 m²` (`config.py`, ampliado respecto a la referencia preliminar de `10 m²` de PR1). Adicionalmente, la capa auxiliar de visualización `patricova_zonas.geojson` aplica `WEB_DISPLAY_MIN_AREA_M2 = 500.0 m²` **únicamente para aligerar el payload web** en GitHub Pages, sin afectar a ninguna métrica analítica ni a la tasa `TDC %`.
2. **Criterio `HECHO-BRUTO` vs `HECHO-DERIVADO`:**
   - Es **`HECHO-BRUTO`** únicamente la magnitud observada o censada en su unidad territorial nativa sin cruce geométrico ni interpolación (p. ej., `pob_total_hab` de una sección censal en el Censo INE, o `precip_estacion_24h_mm` medida en un pluviómetro concreto).
   - Toda magnitud resultante de intersección espacial (`overlay`), diferencia simétrica, ponderación areal, interpolación espacial o combinación estadística (z-scores / Min-Max) es obligatoriamente **`HECHO-DERIVADO`**.
3. **Transparencia ante valores faltantes (`imputado_flag`):** Queda prohibido el borrado silencioso (`drop_na`). Si una sección censal presenta secreto estadístico en renta ADRH, se imputa mediante la mediana de las secciones colindantes del mismo municipio (`MEDIANA_ESPACIAL_MUNICIPAL`) activando `imputado_flag = true`.

---

## 2. Diccionario Maestro de la Capa Analítica (`secciones_eje_estudio.geojson` y `municipios_cv_contextual.geojson`)

| # | Campo (`snake_case`) | Rol Analítico | Naturaleza Epistemológica | Tipo | Unidad | CRS de Cálculo | Fuente Primaria / Fórmula Exacta | Regla de Imputación | Corrección respecto a PR1 |
| :- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `id_unidad` | `DIM` | `VERIFICADO` | `string` | Código oficial (10 díg. CUSEC / 5 díg. INE) | N/A | INE / GVA Dades Obertes (`ca_seccion_censal_20261205` / `ICV.Municipios`). | No imputable (clave primaria). | Unifica nomenclatura y valida longitud exacta (5 o 10 dígitos). |
| 2 | `cod_ine_mun` | `DIM` | `VERIFICADO` | `string` | Código INE (5 dígitos) | N/A | INE (`46181` Oliva, `03102` Pego, `03901` Els Poblets, `03082` Jávea/Xàbia, etc.). | No imputable. | Separa código municipal del nombre textual para cruces SQL en DuckDB. |
| 3 | `municipio` | `DIM` | `VERIFICADO` | `string` | Texto nominal | N/A | Denominación oficial ICV / INE. | No imputable. | Desacoplado de comarca para filtrado limpio. |
| 4 | `comarca` | `DIM` | `VERIFICADO` | `string` | Texto nominal | N/A | Delimitación comarcal ICV (`La Safor`, `La Marina Alta`, `L'Horta Sud`, etc.). | No imputable. | Permite agregación comarcal directa. |
| 5 | `eje_focal` | `DIM` | `VERIFICADO` | `boolean` | Booleano (`true`/`false`) | N/A | `true` para unidades del corredor de estudio detallado: Oliva, Pego, Els Poblets y Jávea/Xàbia. | No imputable. | Sustituye etiquetas ambiguas por partición multiescala explícita. |
| 6 | `cuenca_sector` | `DIM` | `VERIFICADO` | `string` | Texto nominal | N/A | Sector hidro-geomorfológico principal (`Marjal Pego-Oliva / Bullent`, `Río Girona`, `Río Gorgos / Montgó`, `Rambla del Poyo`, `Júcar`, etc.). | Asignación espacial por subcuenca ICV. | Añade contexto físico indispensable para explicar el efecto embudo. |
| 7 | `pob_total_hab` | `HECHO-BRUTO` | `VERIFICADO` | `integer` | `hab` (habitantes) | N/A (nativo CUSEC) | INE ADRH Indicadores Demográficos (Tablas `30841`, `30970`, `31258`, corte 2024). | `NINGUNO` (si falta en sección censal: mediana municipal + `imputado_flag=true`). | Sufijo explícito `_hab` y fuente tabular INE verificada. |
| 8 | `pct_pob_65_mas` | `HECHO-BRUTO` | `VERIFICADO` | `float` | `%` (`0–100`) | N/A (nativo CUSEC) | INE ADRH Indicadores Demográficos (`Porcentaje de población de 65 y más años`, corte 2024). | Mediana municipal si secreto estadístico (`imputado_flag=true`). | Observación censal directa sin estimaciones intermedias. |
| 9 | `pct_hogares_unipersonales` | `HECHO-BRUTO` | `VERIFICADO` | `float` | `%` (`0–100`) | N/A (nativo CUSEC) | INE ADRH Indicadores Demográficos (`Porcentaje de hogares unipersonales`, corte 2024). | Mediana municipal si secreto estadístico (`imputado_flag=true`). | Sustituye la variable ambigua `pob_mujeres_vulnerables` de PR1 por un indicador oficial INE de soledad residencial a nivel `CUSEC`. |
| 10 | `edad_media_anos` | `HECHO-BRUTO` | `VERIFICADO` | `float` | `años` | N/A (nativo CUSEC) | INE ADRH Indicadores Demográficos (`Edad media de la población`, corte 2024). | Mediana municipal si secreto estadístico. | Indicador continuo de envejecimiento verificado. |
| 11 | `renta_media_hogar_eur` | `HECHO-BRUTO` | `VERIFICADO_O_IMPUTADO` (`VERIFICADO` si `imputado_flag=false`; imputado si `true`) | `float` | `EUR/año` (`€`) | N/A (nativo CUSEC) | INE ADRH Renta media y mediana (Tablas `30833` Alicante, `30962` Castellón, `31250` Valencia, corte 2024). | Si secreto estadístico INE: `MEDIANA_ESPACIAL_MUNICIPAL` + `imputado_flag = true`. | Elimina `drop_na()` y alinea el literal exacto con `schema_validator.py` (`VERIFICADO_O_IMPUTADO`). |
| 12 | `pob_65_mas_hab` | `HECHO-DERIVADO` | `VERIFICADO` | `integer` | `hab` (habitantes) | N/A | `round(pob_total_hab * pct_pob_65_mas / 100.0)`. | No aplica. | Conteo absoluto derivado directamente de dos hechos brutos INE. |
| 13 | `indice_fragilidad_unipersonal_65` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `%` compuesto (`0–100`) | N/A | `(pct_pob_65_mas * pct_hogares_unipersonales) / 100.0`. | No aplica. | Proxy transparente de soledad y envejecimiento en planta baja/evacuación autónoma. |
| 14 | `sup_unidad_ha` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `ha` (hectáreas) | `EPSG:25830` | `Área_25830(geometría_unidad) / 10_000`. | No aplica. | Calculada rigurosamente en UTM 30N (`ha`), nunca en grados. |
| 15 | `densidad_hab_km2` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `hab/km²` | `EPSG:25830` | `pob_total_hab / (sup_unidad_ha / 100.0)`. | No aplica. | Unidad estándar demográfica explícita. |
| 16 | `sup_patricova_ha` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `ha` (hectáreas) | `EPSG:25830` | `Área_25830(Unidad ∩ Unión(PATRICOVA)) / 10_000`. | `0.0` si intersección vacía. | **Corregido de PR1:** pasa de `HECHO-BRUTO` a `HECHO-DERIVADO` (requiere `overlay`). |
| 17 | `sup_patricova_alta_ha` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `ha` (hectáreas) | `EPSG:25830` | `Área_25830(Unidad ∩ PATRICOVA[Niveles 1, 2, 3]) / 10_000`. | `0.0` si intersección vacía. | Separa peligrosidad alta (`T=25/100`, calado alto) de la geomorfológica. |
| 18 | `sup_patricova_geomorf_ha` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `ha` (hectáreas) | `EPSG:25830` | `Área_25830(Unidad ∩ PATRICOVA[Nivel 6 y Geomorfológica 7]) / 10_000`. | `0.0` si intersección vacía. | Permite contrastar H1 (papel de marjales y abanicos aluviales). |
| 19 | `sup_dana_2024_ha` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `ha` (hectáreas) | `EPSG:25830` | `Área_25830(Unidad ∩ Huella_DANA_2024_ICV) / 10_000` (servicio oficial `2702_DANA2024`). | `0.0` si fuera de huella 2024. | **Corregido de PR1:** pasa a `HECHO-DERIVADO` y desglosa episodio Oct-2024. |
| 20 | `sup_dana_adam_2026_ha` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `ha` (hectáreas) | `EPSG:25830` | `Área_25830(Unidad ∩ Huella_DANAAdam_2026_ICV) / 10_000` (servicio oficial `2702_DANAAdam2026`). | `0.0` si fuera de huella Oct-2026. | Incorpora la huella empírica oficial de la DANA Adam (18–19 oct. 2026) en La Safor / Marina Alta. |
| 21 | `sup_huella_acum_2022_2026_ha` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `ha` (hectáreas) | `EPSG:25830` | `Área_25830(Unidad ∩ Unión(Huellas 2024 + Adam 2026)) / 10_000`. | `0.0` si sin afectación. | Evita doble conteo espacial mediante unión topológica previa en `EPSG:25830`. |
| 22 | `sup_discordancia_ha` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `ha` (hectáreas) | `EPSG:25830` | `Área_25830((Unidad ∩ Huella_2022_2026) \ Unión(PATRICOVA)) / 10_000`. | `0.0` si sin huella. | Mide en hectáreas físicas exactas el desbordamiento fuera de PATRICOVA. |
| 23 | `tasa_discordancia_cartografica_pct` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `%` (`0–100`) | `EPSG:25830` | `(sup_discordancia_ha / sup_huella_acum_2022_2026_ha) * 100` (0 si `sup_huella == 0`). | `0.0` cuando no existe huella observada. | Métrica clave de auditoría `O1/P1` con denominador explícito y acotación `[0, 100]`. |
| 24 | `pct_unidad_inundada_obs` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `%` (`0–100`) | `EPSG:25830` | `(sup_huella_acum_2022_2026_ha / sup_unidad_ha) * 100`. | No aplica. | Proporción física verificada de la unidad alcanzada por lámina de agua. |
| 25 | `pct_cobertura_patricova` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `%` (`0–100`) | `EPSG:25830` | `(sup_patricova_ha / sup_unidad_ha) * 100`. | No aplica. | Proporción oficial catalogada por PATRICOVA en la unidad. |
| 26 | `precip_max_episodio_mm` | `HECHO-DERIVADO` | `ESTIMADO_PROXY` | `float` | `mm` (`l/m²`) | `EPSG:25830` | Interpolación espacial IDW (`p=2`) en `EPSG:25830` a partir de registros verificados AEMET/AVAMET del episodio crítico (DANA 2024 / DANA Adam 2026). | Interpolado desde red oficial de estaciones. | **Corregido de PR1:** reclasificado como `HECHO-DERIVADO` (`ESTIMADO_PROXY`) en unidades censales. |
| 27 | `pob_expuesta_estimada_hab` | `HECHO-DERIVADO` | `ESTIMADO_PROXY` | `integer` | `hab` (estimados) | `EPSG:25830` | Ponderación areal sobre la fracción inundable/afectada: `round(pob_total_hab * clip(max(pct_unidad_inundada_obs, pct_cobertura_patricova * 0.65) / 100, 0, 1))`. | `PONDERACION_AREAL_25830` | Declarado explícitamente como `ESTIMADO_PROXY` para no confundir con conteo puerta a puerta. |
| 28 | `ratio_presion_estacional` | `HECHO-DERIVADO` | `ESTIMADO_PROXY` | `float` | Multiplicador (`≥ 1.0x`) | N/A | Multiplicador de carga residencial potencial en otoño (`1.0` interior rural hasta `1.74x` litoral turístico Jávea/Els Poblets/Oliva). | Modelo paramétrico municipal/litoral. | Separa población empadronada (`VERIFICADO`) de presión turística potencial (`ESTIMADO_PROXY`). |
| 29 | `pob_potencial_otono_hab` | `HECHO-DERIVADO` | `ESTIMADO_PROXY` | `integer` | `hab` (estimados) | N/A | `round(pob_expuesta_estimada_hab * ratio_presion_estacional)`. | Modelo paramétrico. | Operacionaliza O4/P4 mostrando la brecha padrón vs carga otoñal. |
| 30 | `indice_ivsi` | `HECHO-DERIVADO` | `ESTIMADO_PROXY` | `float` | Escala normalizada `[0–100]` | `EPSG:25830` | Combinación ponderada de z-scores (`35%` `log1p(pct_unidad_inundada_obs * 1.5 + pct_cobertura_patricova * 0.7)`, `25%` inverso de renta ADRH, `25%` fragilidad envejecimiento/unipersonal, `15%` torrencialidad IDW), escalado Min-Max `[0, 100]`. | Componentes trazables en subcampos. | Índice sintético auditable con pesos documentados para priorización 112. |
| 31 | `altitud_media_m` | `HECHO-DERIVADO` | `VERIFICADO` | `float` | `m s.n.m.` | `EPSG:25830` | Cota ortométrica media del centroide muestreada sobre MDT oficial Copernicus DEM. | No aplica. | Conecta directamente la tabla 2D con la escena 3D de relieve topográfico. |
| 32 | `imputado_flag` | `TRAZABILIDAD` | `METADATO_CALIDAD` | `boolean` | Booleano (`true`/`false`) | N/A | `true` si algún `HECHO-BRUTO` de base requirió imputación estadística (p. ej. renta por secreto estadístico). | N/A | Cumple auditoría de calidad y elimina opacidad del `drop_na()` legacy. |
| 33 | `metodo_imputacion` | `TRAZABILIDAD` | `METADATO_CALIDAD` | `string` | Categoría controlada | N/A | `NINGUNO` \| `MEDIANA_ESPACIAL_MUNICIPAL` \| `MEDIANA_COMARCAL` \| `MEDIANA_PROVINCIAL`. | N/A | Explica exactamente qué regla se aplicó cuando `imputado_flag == true`. |
| 34 | `origen_dato` | `TRAZABILIDAD` | `METADATO_CALIDAD` | `string` | Categoría controlada | N/A | `OFICIAL_CONSOLIDADO` (descarga real ICV/INE/AEMET-AVAMET) \| `MOCK` (solo permitido en test sintético previo al cierre). | N/A | Permite que `verify_closure.py` audite automáticamente que no queden registros `MOCK` antes del vídeo. |

---

## 3. Capas Geoespaciales Complementarias y sus Diccionarios Específicos

### 3.1. `patricova_zonas.geojson` (Envolvente preventiva oficial ICV)
- `id_recinto` (`DIM`, `string`): Identificador único de polígono PATRICOVA.
- `nivel_patricova` (`DIM`, `string`): Nivel oficial (`Nivel 1` a `Nivel 6` / `Geomorfológica` / categoría oficial ICV).
- `peligrosidad_etiqueta` (`DIM`, `string`): Descripción legible (`Alta (T=25, >0.8m)`, `Media (T=100)`, `Baja / Geomorfológica`, etc.).
- `sup_recinto_ha` (`HECHO-DERIVADO`, `VERIFICADO`, `ha`): Superficie métrica calculada en `EPSG:25830`.
- `origen_dato` (`TRAZABILIDAD`, `string`): `OFICIAL_CONSOLIDADO` (ICV GVA).

### 3.2. `eventos_inundacion_2022_2026.geojson` (Huellas empíricas multi-temporales)
Contiene los 4 polígonos vectoriales verificados (`DANA_2024_OCT`, `DANA_ADAM_2026_OCT`, `DISCORDANCIA_2024`, `DISCORDANCIA_ADAM_2026`). El episodio `DANA_2022_NOV` no dispone de huella poligonal oficial WFS y se recoge exclusivamente como registros pluviométricos puntuales en `estaciones_pluviometria_episodios.geojson`.
- `id_huella` (`DIM`, `string`): Clave primaria del polígono de lámina observada o discordancia.
- `id_episodio` (`DIM`, `string`): `DANA_2024_OCT` \| `DANA_ADAM_2026_OCT` \| `DISCORDANCIA_2024` \| `DISCORDANCIA_ADAM_2026`.
- `fecha_pico` (`DIM`, `string` ISO-8601): `2024-10-29` \| `2026-10-18`.
- `fuente_cartografica` (`DIM`, `string`): `ICV WFS 2702_DANA2024 / Copernicus EMSR773` \| `ICV WFS 2702_DANAAdam2026` \| Diferencia geométrica `Huella \ PATRICOVA` en `EPSG:25830`.
- `naturaleza_huella` (`TRAZABILIDAD`, `string`): `VERIFICADO`.
- `sup_huella_ha` (`HECHO-DERIVADO`, `ha`): Superficie del polígono en `EPSG:25830`.
- `sup_fuera_patricova_ha` (`HECHO-DERIVADO`, `ha`): Diferencia geométrica `Huella \ PATRICOVA` en `EPSG:25830`.
