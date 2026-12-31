/**
 * Configuración central de la aplicación web PR2.
 * TODAS las rutas de datos son estrictamente relativas (`./data/...`) para compatibilidad
 * con subrutas de GitHub Pages (`https://<usuario>.github.io/<repo>/`) y servidor local.
 */

export const DATA_PATHS = {
  manifest: "./data/data_manifest.json",
  findings: "./data/hallazgos_clave.json",
  municipios: "./data/municipios_cv_contextual.geojson",
  secciones: "./data/secciones_eje_estudio.geojson",
  patricova: "./data/patricova_zonas.geojson",
  eventos: "./data/eventos_inundacion_2022_2026.geojson",
  estaciones: "./data/estaciones_pluviometria_episodios.geojson",
  relieve3d: "./data/relieve_3d_malla.json",
};

/**
 * Servicios WMS oficiales del Institut Cartogràfic Valencià (ICV / visor.gva.es)
 * protegidos con circuit-breaker y fallback estático vectorial en `map_engine.js`.
 */
export const ICV_WMS_SERVICES = {
  mapaBase: {
    label: "ICV Mapa Base CV (WMS)",
    tileUrl:
      "https://terramapas.icv.gva.es/01_MapaBase/wms?service=WMS&request=GetMap&version=1.1.1&layers=MapaBase&styles=&format=image/png&transparent=false&srs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}",
  },
  patricovaWms: {
    label: "ICV PATRICOVA Oficial (WMS)",
    tileUrl:
      "https://carto.icv.gva.es/arcgis/services/tm_infraestructuras/ordenacion_territorial/MapServer/WmsServer?service=WMS&request=GetMap&version=1.1.1&layers=2&styles=&format=image/png&transparent=true&srs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}",
  },
};

/**
 * Paletas científicamente validadas y seguras para daltonismo (cero escala semáforo rojo-verde).
 */
export const PALETTES = {
  scientific: {
    name: "Científica (YlGnBu / Viridis)",
    choropleth: ["#10253f", "#1d4e78", "#2b83ba", "#66c2a5", "#fdae61", "#f46d43"],
    patricova: {
      "Nivel 1": "#08306b",
      "Nivel 2": "#08519c",
      "Nivel 3": "#2171b5",
      "Nivel 4": "#4292c6",
      "Nivel 5": "#6baed6",
      "Nivel 6": "#9ecae1",
      "Geomorfológica": "#6b7280",
    },
    dana2024: "#38bdf8",
    danaAdam2026: "#f59e0b",
    discordancia: "#e879f9",
  },
  colorblind: {
    name: "Daltonismo Alto Contraste (Cividis / Okabe-Ito)",
    choropleth: ["#00204d", "#2c456e", "#57687c", "#848b78", "#b9ad5c", "#fde725"],
    patricova: {
      "Nivel 1": "#004c6d",
      "Nivel 2": "#0072b2",
      "Nivel 3": "#3d95c9",
      "Nivel 4": "#56b4e9",
      "Nivel 5": "#8bcdf2",
      "Nivel 6": "#bce0f7",
      "Geomorfológica": "#7f7f7f",
    },
    dana2024: "#56b4e9",
    danaAdam2026: "#e69f00",
    discordancia: "#cc79a7",
  },
};

/**
 * Catálogo de métricas representables en coropletas y en la escena 3D, con su rol y naturaleza.
 */
export const METRICS_CATALOG = {
  indice_ivsi: {
    label: "Índice IVSI de Vulnerabilidad Socioclimática (0–100)",
    shortLabel: "IVSI (0–100)",
    unit: "pts (0–100)",
    role: "HECHO-DERIVADO",
    nature: "ESTIMADO_PROXY",
    stops: [15, 30, 45, 60, 75, 90],
  },
  tasa_discordancia_cartografica_pct: {
    label: "Tasa de Discordancia Cartográfica fuera de PATRICOVA (%)",
    shortLabel: "Discordancia TDC (%)",
    unit: "%",
    role: "HECHO-DERIVADO",
    nature: "VERIFICADO",
    stops: [0, 10, 25, 45, 65, 85],
  },
  sup_dana_adam_2026_ha: {
    label: "Huella Empírica DANA Adam Oct. 2026 (ha)",
    shortLabel: "DANA Adam 2026 (ha)",
    unit: "ha",
    role: "HECHO-DERIVADO",
    nature: "VERIFICADO",
    stops: [0, 2, 10, 30, 80, 200],
  },
  sup_dana_2024_ha: {
    label: "Huella Empírica DANA 29 Oct. 2024 (ha)",
    shortLabel: "DANA 2024 (ha)",
    unit: "ha",
    role: "HECHO-DERIVADO",
    nature: "VERIFICADO",
    stops: [0, 15, 80, 250, 700, 1500],
  },
  renta_media_hogar_eur: {
    label: "Renta Neta Media por Hogar — INE ADRH (€/año)",
    shortLabel: "Renta Hogar (€)",
    unit: "€/año",
    role: "HECHO-BRUTO",
    nature: "VERIFICADO",
    stops: [22000, 26000, 30000, 35000, 42000, 52000],
  },
  pct_pob_65_mas: {
    label: "Envejecimiento: Población ≥ 65 años (%)",
    shortLabel: "Población ≥65 (%)",
    unit: "%",
    role: "HECHO-BRUTO",
    nature: "VERIFICADO",
    stops: [12, 18, 23, 28, 34, 42],
  },
};

/**
 * Capítulos del Scrollytelling Editorial (activo por defecto al cargar la web).
 * Cada capítulo sincroniza cámara MapLibre, escala territorial, métrica y capas temáticas.
 */
export const STORY_CHAPTERS = [
  {
    id: "cap-1",
    num: "01 / 06",
    pill: "01 · Macro CV",
    title: "Comunitat Valenciana: dos DANAs históricas en 24 meses",
    badge: { text: "HECHO VERIFICADO · ICV + INE", cls: "badge-verified" },
    body: "Entre octubre de 2024 y octubre de 2026, dos episodios convectivos extremos han sometido a prueba de estrés la cartografía preventiva del PATRICOVA en 542 municipios valencianos. Frente al visor plano heredado de PR1, este mapa articula intersecciones métricas reales en EPSG:25830.",
    finding: "La DANA del 29/10/2024 anegó 42.550 ha en el eje Magro–Poyo–Albufera; dos años después, la DANA Adam (18–19/10/2026) golpeó de lleno el corredor litoral La Safor – La Marina Alta.",
    limitation: "Escala municipal agregada en esta vista general; el análisis de vulnerabilidad fina requiere bajar a sección censal (CUSEC) en los capítulos siguientes.",
    camera: { center: [-0.42, 39.32], zoom: 7.6, pitch: 0, bearing: 0 },
    scale: "municipios",
    metric: "sup_dana_2024_ha",
    temporal: "dana2024",
    layers: { patricova: false, dana2024: true, danaAdam2026: true, discordancia: false, estaciones: true },
  },
  {
    id: "cap-2",
    num: "02 / 06",
    pill: "02 · DANA 2024",
    title: "Octubre 2024 en L'Horta Sud y Ribera: cuando el agua rebasa el mapa",
    badge: { text: "AUDITORÍA P1 · EPSG:25830", cls: "badge-verified" },
    body: "Con 771,8 mm en Turís (184,6 mm/1h) y 491,2 mm en Chiva, la avenida de la Rambla del Poyo y el Río Magro desbordó los cauces principales y ocupó llanuras urbanizadas que no figuraban dentro de la envolvente oficial de peligrosidad PATRICOVA.",
    finding: "La capa magenta resalta la discordancia cartográfica real (Huella ICV 2702_DANA2024 \\ PATRICOVA), cuantificada en hectáreas exactas mediante overlay topológico.",
    limitation: "PATRICOVA modela desbordamiento fluvial para periodos de retorno históricos (T=25/100/500), no la impermeabilización urbana reciente ni flujos laminares en viario.",
    camera: { center: [-0.43, 39.34], zoom: 10.2, pitch: 28, bearing: -12 },
    scale: "municipios",
    metric: "tasa_discordancia_cartografica_pct",
    temporal: "dana2024",
    layers: { patricova: true, dana2024: true, danaAdam2026: false, discordancia: true, estaciones: true },
  },
  {
    id: "cap-3",
    num: "03 / 06",
    pill: "03 · DANA Adam",
    title: "DANA Adam (18–19 oct. 2026): el anfiteatro Oliva–Pego–Els Poblets",
    badge: { text: "FOCO LOCAL · LA SAFOR / MARINA ALTA", cls: "badge-verified" },
    body: "En el corredor litoral donde se unen La Safor y La Marina Alta, el efecto barrera de las sierras de Mostalla, Segària y la Vall d'Ebo disparó lluvias de 640 mm en Oliva y 134 mm en 60 minutos en Pego, colapsando el Marjal de Pego-Oliva y desbordando el Río Girona sobre Els Poblets.",
    finding: "La huella oficial ICV (2702_DANAAdam2026) concentra el 89% de su superficie en Oliva (823,1 ha), Els Poblets (67,5 ha) y Pego (23,3 ha), con calados verificados SGRT y confinamiento excepcional CECOPI.",
    limitation: "Las cuencas cortas mediterráneas responden en menos de 90 minutos: la cartografía post-evento captura la lámina fluvial persistente pero puede omitir picos pluviales efímeros.",
    camera: { center: [-0.06, 38.875], zoom: 11.4, pitch: 35, bearing: 10 },
    scale: "secciones",
    metric: "sup_dana_adam_2026_ha",
    temporal: "adam2026",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: true },
  },
  {
    id: "cap-4",
    num: "04 / 06",
    pill: "04 · Jávea y P2",
    title: "Jávea/Xàbia y la asimetría bimodal entre renta y riesgo",
    badge: { text: "HALLAZGO P2 · VERIFICADO + LÍMITE", cls: "badge-proxy" },
    body: "Al bajar a sección censal (INE ADRH) se desmonta la idea de una relación lineal entre pobreza e inundación: en Pego y el casco bajo de Oliva el riesgo coincide con rentas más modestas, mientras en el litoral de Jávea (Gorgos y El Arenal) rentas medias-altas ocupan antiguos saladares y abanicos aluviales.",
    finding: "Durante la DANA Adam, Jávea registró 429 mm en Balcón al Mar y >140 rescates; sin embargo, la huella fluvial WFS de ICV solo digitalizó el eje Girona–Oliva, revelando un segundo punto ciego en anegamiento pluvial urbano.",
    limitation: "Sesgo MAUP a escala de sección censal y ausencia de cota de planta habitada (planta baja vs. pisos altos) en los microdatos abiertos del INE.",
    camera: { center: [0.145, 38.788], zoom: 11.8, pitch: 32, bearing: -14 },
    scale: "secciones",
    metric: "renta_media_hogar_eur",
    temporal: "adam2026",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: false, estaciones: true },
  },
  {
    id: "cap-5",
    num: "05 / 06",
    pill: "05 · Islas IVSI",
    title: "Islas de vulnerabilidad crítica (IVSI) para priorización 112 / ES-Alert",
    badge: { text: "MODELO P3 · ESTIMADO PROXY", cls: "badge-proxy" },
    body: "Un calado de 80 cm tiene consecuencias radicalmente distintas según quién viva detrás de la puerta. El Índice IVSI (0–100) combina exposición física verificada, inverso de renta ADRH, envejecimiento (≥65 años), hogares unipersonales y torrencialidad IDW.",
    finding: "Las secciones con IVSI más alto del corredor señalan los barrios prioritarios para planes municipales de evacuación asistida, drenaje SUDS y avisos tempranos.",
    limitation: "El IVSI es un indicador compuesto (ESTIMADO_PROXY) sensible a sus ponderaciones (35/25/25/15); cada componente bruto sigue accesible de forma desglosada en el inspector.",
    camera: { center: [-0.02, 38.855], zoom: 11.0, pitch: 40, bearing: 6 },
    scale: "secciones",
    metric: "indice_ivsi",
    temporal: "comparar",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: false },
  },
  {
    id: "cap-6",
    num: "06 / 06",
    pill: "06 · Presión Otoño",
    title: "El riesgo oculto del otoño mediterráneo y el salto al relieve 3D",
    badge: { text: "HALLAZGO P4 · ESTIMADO PROXY", cls: "badge-proxy" },
    body: "El padrón municipal del INE subestima la población real presente en Jávea, Els Poblets y la playa de Oliva durante septiembre y octubre, justo cuando la temperatura del Mediterráneo dispara la convección de las DANAs.",
    finding: "La carga residencial potencial otoñal eleva notablemente las personas expuestas frente al padrón base. Desplázate a la Escena 3D inferior para explorar cómo las sierras de Segària, Vall d'Ebo y el Montgó actúan como embudo topográfico.",
    limitation: "Sin registros públicos de telefonía móvil por antena, la estacionalidad se modela como multiplicador paramétrico litoral debidamente etiquetado como PROXY.",
    camera: { center: [0.02, 38.845], zoom: 10.7, pitch: 48, bearing: 18 },
    scale: "secciones",
    metric: "tasa_discordancia_cartografica_pct",
    temporal: "comparar",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: true },
  },
];
