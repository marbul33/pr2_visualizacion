/**
 * Configuración central de la aplicación web PR2.
 * Rutas 100% relativas (`./data/...`) para GitHub Pages y servidor local.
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
 * Servicios WMS oficiales del ICV (opcionales, con fallback automático local).
 */
export const ICV_WMS_SERVICES = {
  mapaBase: {
    label: "ICV Mapa Base CV (WMS)",
    tileUrl:
      "https://terramapas.icv.gva.es/01_MapaBase/wms?service=WMS&request=GetMap&version=1.1.1&layers=MapaBase&styles=&format=image/png&transparent=false&srs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}",
  },
};

/**
 * Paletas editoriales sobrias (claro, oscuro y variante segura para daltonismo).
 * Sin tonos neón: escala secuencial papel-tinta / azul pizarra / ocre / burdeos.
 */
export const THEMES = {
  light: {
    sea: "#e7eef2",
    landBorder: "#b9b3a6",
    focalBorder: "#1a1917",
    secBorder: "#6b655c",
    patricovaLine: "#5a7d9a",
    stationStroke: "#ffffff",
  },
  dark: {
    sea: "#0f1419",
    landBorder: "#3a404a",
    focalBorder: "#efece6",
    secBorder: "#8c929c",
    patricovaLine: "#7fa2bf",
    stationStroke: "#14181d",
  },
};

export const PALETTES = {
  editorial: {
    name: "Editorial (pizarra y ocre)",
    light: {
      choropleth: ["#f2f0ea", "#d9e1e6", "#aec2d0", "#7195ad", "#3d6b8a", "#1f3a52"],
      patricova: {
        "Nivel 1": "#294b66",
        "Nivel 2": "#3e6786",
        "Nivel 3": "#5b84a1",
        "Nivel 4": "#7fa3bc",
        "Nivel 5": "#a5bfd1",
        "Nivel 6": "#c8d7e2",
        "Geomorfológica": "#9e988c",
      },
      dana2024: "#2b6c94",
      danaAdam2026: "#b06818",
      discordance: "#8c2638",
    },
    dark: {
      choropleth: ["#1e242b", "#2a3846", "#3a5368", "#51738f", "#7398b5", "#a8c6de"],
      patricova: {
        "Nivel 1": "#2e5473",
        "Nivel 2": "#3f6d91",
        "Nivel 3": "#5887aa",
        "Nivel 4": "#74a1c1",
        "Nivel 5": "#97bad2",
        "Nivel 6": "#b9d1e1",
        "Geomorfológica": "#6d7075",
      },
      dana2024: "#5ca0c9",
      danaAdam2026: "#d99b4c",
      discordance: "#d46a7a",
    },
  },
  colorblind: {
    name: "Daltonismo (Cividis sobria)",
    light: {
      choropleth: ["#efece4", "#cbc9bf", "#9da4aa", "#6c7f92", "#3b5b78", "#0e3759"],
      patricova: {
        "Nivel 1": "#1b4965",
        "Nivel 2": "#2c6384",
        "Nivel 3": "#487fa1",
        "Nivel 4": "#689cbc",
        "Nivel 5": "#8db7d0",
        "Nivel 6": "#b8d2e2",
        "Geomorfológica": "#8c8c8c",
      },
      dana2024: "#3b7ea1",
      danaAdam2026: "#cc8a00",
      discordance: "#9b5079",
    },
    dark: {
      choropleth: ["#1d232b", "#394452", "#596573", "#7f8680", "#ada676", "#e0cf79"],
      patricova: {
        "Nivel 1": "#245270",
        "Nivel 2": "#346c8f",
        "Nivel 3": "#5086a9",
        "Nivel 4": "#6ea0c0",
        "Nivel 5": "#93b9d2",
        "Nivel 6": "#bbd3e3",
        "Geomorfológica": "#7a7d82",
      },
      dana2024: "#6baed6",
      danaAdam2026: "#e6ab02",
      discordance: "#c87ba5",
    },
  },
};

export const METRICS_CATALOG = {
  indice_ivsi: {
    shortLabel: "Índice IVSI (0–100 · proxy)",
    unit: "pts",
    stops: [15, 30, 45, 60, 75, 90],
  },
  tasa_discordancia_cartografica_pct: {
    shortLabel: "Discordancia fuera de PATRICOVA (%)",
    unit: "%",
    stops: [0, 10, 25, 45, 65, 85],
  },
  sup_dana_adam_2026_ha: {
    shortLabel: "Huella DANA Adam 2026 (ha)",
    unit: "ha",
    stops: [0, 2, 10, 30, 80, 200],
  },
  sup_dana_2024_ha: {
    shortLabel: "Huella DANA octubre 2024 (ha)",
    unit: "ha",
    stops: [0, 15, 80, 250, 700, 1500],
  },
  renta_media_hogar_eur: {
    shortLabel: "Renta media por hogar (ADRH €)",
    unit: "€",
    stops: [22000, 26000, 30000, 35000, 42000, 52000],
  },
  pct_pob_65_mas: {
    shortLabel: "Población ≥ 65 años (%)",
    unit: "%",
    stops: [12, 18, 23, 28, 34, 42],
  },
};

/**
 * 6 capítulos integrados sobre el mapa full-screen.
 * Textos breves, limpios y rigurosos.
 */
export const STORY_CHAPTERS = [
  {
    id: "cap-1",
    num: "Capítulo I",
    title: "Dos DANAs en dos años sobre la Comunitat Valenciana",
    body: "Entre octubre de 2024 y octubre de 2026, dos episodios extremos han puesto a prueba el plan oficial PATRICOVA en los 542 municipios valencianos.",
    finding: "La DANA del 29/10/2024 anegó 42.550 ha en el eje Magro–Poyo–Albufera; dos años después, la DANA Adam (18–19/10/2026) golpeó La Safor y La Marina Alta.",
    limit: "Vista municipal agregada. Al avanzar bajamos a sección censal (CUSEC).",
    camera: { center: [-0.55, 39.28], zoom: 7.45, pitch: 0, bearing: 0 },
    scale: "municipios",
    metric: "sup_dana_2024_ha",
    layers: { patricova: false, dana2024: true, danaAdam2026: true, discordancia: false, estaciones: false },
  },
  {
    id: "cap-2",
    num: "Capítulo II",
    title: "Octubre de 2024: cuando el agua rebasa el mapa",
    body: "Con 771,8 mm en Turís y 491,2 mm en Chiva, el desbordamiento del Magro y la rambla del Poyo ocupó suelo urbano fuera de los límites previstos por PATRICOVA.",
    finding: "Un 16,5 % de la huella oficial (7.031,9 ha, en burdeos) quedó fuera de la envolvente preventiva.",
    limit: "PATRICOVA refleja periodos de retorno históricos, no la impermeabilización urbana reciente.",
    camera: { center: [-0.52, 39.34], zoom: 10.0, pitch: 22, bearing: -8 },
    scale: "municipios",
    metric: "tasa_discordancia_cartografica_pct",
    layers: { patricova: true, dana2024: true, danaAdam2026: false, discordancia: true, estaciones: true },
  },
  {
    id: "cap-3",
    num: "Capítulo III",
    title: "DANA Adam (2026): Oliva, Pego y Els Poblets",
    body: "Las sierras de Mostalla, Segària y la Vall d'Ebo frenaron el aire húmedo y dejaron 640 mm en Oliva y 134 mm en una hora en Pego, desbordando el río Girona en Els Poblets.",
    finding: "La huella ICV suma 1.022,8 ha concentradas en Oliva (822,4 ha), Els Poblets (66,4 ha) y Pego (23,3 ha).",
    limit: "La capa fluvial registra la lámina persistente, no anegamientos pluviales breves en casco urbano.",
    camera: { center: [-0.11, 38.88], zoom: 11.2, pitch: 28, bearing: 6 },
    scale: "secciones",
    metric: "sup_dana_adam_2026_ha",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: true },
  },
  {
    id: "cap-4",
    num: "Capítulo IV",
    title: "Jávea y la brecha bimodal entre renta y riesgo",
    body: "Al cruzar los datos de renta del INE (ADRH) con el riesgo aparece un patrón dual: rentas modestas en el interior inundable de Oliva y Pego, y rentas altas en el litoral de Jávea.",
    finding: "Jávea registró 429 mm y más de 140 rescates en 2026, aunque su huella pluvial no figura en el WFS fluvial del ICV.",
    limit: "Efecto MAUP: una sección censal mezcla plantas bajas vulnerables con bloques en altura.",
    camera: { center: [0.11, 38.79], zoom: 11.5, pitch: 24, bearing: -10 },
    scale: "secciones",
    metric: "renta_media_hogar_eur",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: false, estaciones: true },
  },
  {
    id: "cap-5",
    num: "Capítulo V",
    title: "Islas de vulnerabilidad socioclimática (IVSI)",
    body: "Ochenta centímetros de agua pesan distinto según quién viva detrás de la puerta. El índice IVSI combina exposición física, renta, población mayor de 65 años y hogares unipersonales.",
    finding: "Las secciones más críticas se sitúan en Oliva (4618104001) y Els Poblets (0390101001).",
    limit: "IVSI es un índice sintético (proxy). El INE no publica en qué planta vive cada residente.",
    camera: { center: [-0.07, 38.86], zoom: 10.9, pitch: 30, bearing: 4 },
    scale: "secciones",
    metric: "indice_ivsi",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: false },
  },
  {
    id: "cap-6",
    num: "Capítulo VI",
    title: "La presión del otoño y el paso al relieve 3D",
    body: "Las segundas residencias litorales elevan la población expuesta justo en septiembre y octubre, cuando el Mediterráneo cálido alimenta las DANAs.",
    finding: "En los 4 municipios focales, el proxy otoñal pasa de 21.050 a 32.712 personas potenciales (+55,4 %).",
    limit: "Estimación paramétrica; precisaría datos agregados de telefonía móvil para ocupación horaria exacta.",
    camera: { center: [-0.03, 38.85], zoom: 10.5, pitch: 38, bearing: 12 },
    scale: "secciones",
    metric: "tasa_discordancia_cartografica_pct",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: true },
  },
];
