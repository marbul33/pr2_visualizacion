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
 * Capas base oficiales Esri World Gray Canvas (sin API key, iguales a leaflet::providers$Esri.WorldGrayCanvas)
 * con capa Reference de nombres de ciudades separada para dibujarla SIEMPRE por encima de las huellas.
 */
export const BASEMAPS = {
  light: {
    name: "Esri World Light Gray Canvas",
    baseTiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    ],
    labelTiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    ],
  },
  dark: {
    name: "Esri World Dark Gray Canvas",
    baseTiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    ],
    labelTiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    ],
  },
};

export const ICV_WMS_SERVICES = {
  mapaBase: {
    label: "ICV Mapa Base CV (WMS)",
    tileUrl:
      "https://terramapas.icv.gva.es/01_MapaBase/wms?service=WMS&request=GetMap&version=1.1.1&layers=MapaBase&styles=&format=image/png&transparent=false&srs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}",
  },
};

/**
 * Vista original centrada (Comunitat Valenciana completa, norte arriba, sin inclinación).
 */
export const HOME_CAMERA = {
  center: [-0.45, 39.25],
  zoom: 7.45,
  pitch: 0,
  bearing: 0,
};

export const FREE_VIEW_CAMERA = {
  center: [-0.28, 39.12],
  zoom: 8.15,
  pitch: 0,
  bearing: 0,
};

/**
 * Paleta sobria y legible sobre mapa base gris (claro / oscuro + opción daltonismo).
 */
export const THEMES = {
  light: {
    sea: "#e4eaee",
    landFallback: "#efede8",
    landBorder: "#9e988c",
    focalBorder: "#1a1917",
    focalTint: "#1f3a52",
    secBorder: "#7a746a",
    patricovaLine: "#476f91",
    stationStroke: "#ffffff",
  },
  dark: {
    sea: "#12161b",
    landFallback: "#21262d",
    landBorder: "#4e5561",
    focalBorder: "#efece6",
    focalTint: "#7fa2bf",
    secBorder: "#7f8691",
    patricovaLine: "#6c98bc",
    stationStroke: "#14181d",
  },
};

export const PALETTES = {
  editorial: {
    patricova: {
      "Nivel 1": "#1d4668",
      "Nivel 2": "#2d5f85",
      "Nivel 3": "#487ca1",
      "Nivel 4": "#6c99b8",
      "Nivel 5": "#95b7ce",
      "Nivel 6": "#c0d4e2",
      "Geomorfológica": "#8c877c",
    },
    light: {
      dana2024: "#256d9c",
      danaAdam2026: "#c26d15",
      discordance: "#961e36",
    },
    dark: {
      dana2024: "#52a2d6",
      danaAdam2026: "#e3a148",
      discordance: "#e06279",
    },
  },
  colorblind: {
    patricova: {
      "Nivel 1": "#184260",
      "Nivel 2": "#285d80",
      "Nivel 3": "#457da0",
      "Nivel 4": "#689cbc",
      "Nivel 5": "#8db7d0",
      "Nivel 6": "#b8d2e2",
      "Geomorfológica": "#7f7f7f",
    },
    light: {
      dana2024: "#0072b2",
      danaAdam2026: "#d68f00",
      discordance: "#994f88",
    },
    dark: {
      dana2024: "#56b4e9",
      danaAdam2026: "#f0b429",
      discordance: "#d682be",
    },
  },
};

/**
 * 6 capítulos narrativos flotantes sobre el mapa base gris con ciudades visibles.
 */
export const STORY_CHAPTERS = [
  {
    id: "cap-1",
    num: "Capítulo I",
    title: "Dos DANAs en dos años sobre la Comunitat Valenciana",
    body: "Entre octubre de 2024 y octubre de 2026, dos episodios extremos han puesto a prueba el plan oficial PATRICOVA en los 542 municipios valencianos.",
    finding: "La DANA del 29/10/2024 anegó 42.550 ha en el eje Magro–Poyo–Albufera; dos años después, la DANA Adam (18–19/10/2026) golpeó La Safor y La Marina Alta.",
    limit: "Vista general autonómica. Al seguir bajando nos acercamos a escala de calle y barrio.",
    camera: { center: [-0.55, 39.26], zoom: 7.55, pitch: 0, bearing: 0 },
    scale: "municipios",
    layers: { patricova: false, dana2024: true, danaAdam2026: true, discordancia: false, estaciones: false },
  },
  {
    id: "cap-2",
    num: "Capítulo II",
    title: "Octubre de 2024: cuando el agua rebasa el mapa",
    body: "Con 771,8 mm en Turís y 491,2 mm en Chiva, el desbordamiento del Magro y la rambla del Poyo ocupó suelo urbano fuera de los límites previstos por PATRICOVA.",
    finding: "Un 16,5 % de la huella oficial (7.031,9 ha, en burdeos) quedó fuera de la envolvente preventiva.",
    limit: "PATRICOVA refleja periodos de retorno históricos, no la impermeabilización urbana reciente.",
    camera: { center: [-0.52, 39.34], zoom: 10.1, pitch: 20, bearing: -6 },
    scale: "municipios",
    layers: { patricova: true, dana2024: true, danaAdam2026: false, discordancia: true, estaciones: true },
  },
  {
    id: "cap-3",
    num: "Capítulo III",
    title: "DANA Adam (2026): Oliva, Pego y Els Poblets",
    body: "Las sierras de Mostalla, Segària y la Vall d'Ebo frenaron el aire húmedo y dejaron 640 mm en Oliva y 134 mm en una hora en Pego, desbordando el río Girona en Els Poblets.",
    finding: "La huella ICV suma 1.022,8 ha concentradas en Oliva (822,4 ha), Els Poblets (66,4 ha) y Pego (23,3 ha).",
    limit: "La capa fluvial registra la lámina persistente, no anegamientos pluviales breves en casco urbano.",
    camera: { center: [-0.11, 38.88], zoom: 11.25, pitch: 24, bearing: 4 },
    scale: "secciones",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: true },
  },
  {
    id: "cap-4",
    num: "Capítulo IV",
    title: "Jávea y la brecha entre renta y riesgo",
    body: "Al cruzar los datos de renta del INE (ADRH) con el riesgo aparece un patrón dual: rentas modestas en el interior inundable de Oliva y Pego, y rentas altas en el litoral de Jávea.",
    finding: "Jávea registró 429 mm y más de 140 rescates en 2026, aunque su huella pluvial no figura en el WFS fluvial del ICV.",
    limit: "Efecto MAUP: una sección censal mezcla plantas bajas vulnerables con bloques en altura.",
    camera: { center: [0.11, 38.79], zoom: 11.55, pitch: 18, bearing: -8 },
    scale: "secciones",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: false, estaciones: true },
  },
  {
    id: "cap-5",
    num: "Capítulo V",
    title: "Dónde se concentra la población más vulnerable",
    body: "Ochenta centímetros de agua pesan distinto según quién viva detrás de la puerta: combinamos exposición física, renta, población mayor de 65 años y hogares unipersonales.",
    finding: "Las secciones más críticas se sitúan en Oliva (4618104001) y Els Poblets (0390101001). Pulsa sobre cualquier polígono para abrir su ficha.",
    limit: "El INE no publica en qué planta vive cada residente mayor de 65 años.",
    camera: { center: [-0.07, 38.86], zoom: 11.0, pitch: 22, bearing: 0 },
    scale: "secciones",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: true },
  },
  {
    id: "cap-6",
    num: "Capítulo VI",
    title: "La presión del otoño y el relieve 3D",
    body: "Las segundas residencias litorales elevan la población expuesta justo en septiembre y octubre, cuando el Mediterráneo cálido alimenta las DANAs.",
    finding: "En los 4 municipios focales, el proxy otoñal pasa de 21.050 a 32.712 personas potenciales (+55,4 %). Baja ahora al relieve 3D para entender la forma de la cuenca.",
    limit: "Estimación paramétrica; precisaría datos agregados de telefonía móvil para ocupación horaria exacta.",
    camera: { center: [-0.03, 38.85], zoom: 10.6, pitch: 28, bearing: 8 },
    scale: "secciones",
    layers: { patricova: true, dana2024: false, danaAdam2026: true, discordancia: true, estaciones: true },
  },
];
