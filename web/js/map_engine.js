/**
 * Motor MapLibre GL JS con mapa base Esri Gray Canvas, contorno único exterior CV
 * y capas interactivas sin rejilla municipal.
 */

import { BASEMAPS, HOME_CAMERA, ICV_WMS_SERVICES, PALETTES, THEMES } from "./config.js";

function activeEventColors(paletteKey, themeKey) {
  const pal = PALETTES[paletteKey] || PALETTES.editorial;
  return pal[themeKey] || pal.light;
}

function buildPatricovaColorExpression(paletteKey) {
  const p = (PALETTES[paletteKey] || PALETTES.editorial).patricova;
  return [
    "match",
    ["get", "nivel_patricova"],
    "Nivel 1", p["Nivel 1"],
    "Nivel 2", p["Nivel 2"],
    "Nivel 3", p["Nivel 3"],
    "Nivel 4", p["Nivel 4"],
    "Nivel 5", p["Nivel 5"],
    "Nivel 6", p["Nivel 6"],
    "Geomorfológica", p["Geomorfológica"],
    "#8c8c8c",
  ];
}

// Proyección Mercator para alinear píxel a píxel el contorno exterior con MapLibre (EPSG:3857).
function buildCvOuterBorderDataUrl(municipiosGeojson, colorHex = "#1a1917") {
  const lonMin = -1.58, lonMax = 0.58;
  const latMin = 37.80, latMax = 40.84;
  const mercY = (lat) => Math.asinh(Math.tan((lat * Math.PI) / 180));
  const myMin = mercY(latMin);
  const myMax = mercY(latMax);

  const w = 1200;
  const h = Math.round(w * ((myMax - myMin) / (((lonMax - lonMin) * Math.PI) / 180)));

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mctx = maskCanvas.getContext("2d");

  const px = (lon) => ((lon - lonMin) / (lonMax - lonMin)) * w;
  const py = (lat) => ((myMax - mercY(lat)) / (myMax - myMin)) * h;

  mctx.fillStyle = "#000000";
  const drawRings = (rings) => {
    mctx.beginPath();
    rings.forEach((ring) => {
      ring.forEach((pt, idx) => {
        if (idx === 0) mctx.moveTo(px(pt[0]), py(pt[1]));
        else mctx.lineTo(px(pt[0]), py(pt[1]));
      });
      mctx.closePath();
    });
    mctx.fill();
  };

  municipiosGeojson.features.forEach((f) => {
    if (!f.geometry) return;
    if (f.geometry.type === "Polygon") drawRings(f.geometry.coordinates);
    else if (f.geometry.type === "MultiPolygon") f.geometry.coordinates.forEach(drawRings);
  });

  // Cerrar rendijas microscópicas entre municipios (1 px de expansión interior)
  const srcData = mctx.getImageData(0, 0, w, h).data;
  const inside = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) inside[i] = srcData[i * 4 + 3] > 60 ? 1 : 0;

  const solid = new Uint8Array(inside);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!inside[idx]) {
        const n = inside[idx - 1] + inside[idx + 1] + inside[idx - w] + inside[idx + w];
        if (n >= 3) solid[idx] = 1;
      }
    }
  }

  // Parsear color HEX del borde
  const cleanHex = colorHex.replace("#", "");
  const br = parseInt(cleanHex.slice(0, 2), 16);
  const bg = parseInt(cleanHex.slice(2, 4), 16);
  const bb = parseInt(cleanHex.slice(4, 6), 16);

  const outCanvas = document.createElement("canvas");
  outCanvas.width = w;
  outCanvas.height = h;
  const octx = outCanvas.getContext("2d");
  const outImg = octx.createImageData(w, h);
  const od = outImg.data;

  // Borde grueso limpio (radio 3 px) solo en el perímetro exterior de la CV
  const rad = 3;
  for (let y = rad; y < h - rad; y++) {
    for (let x = rad; x < w - rad; x++) {
      const idx = y * w + x;
      if (!solid[idx]) continue;
      let isEdge = false;
      for (let dy = -rad; dy <= rad && !isEdge; dy++) {
        const row = (y + dy) * w;
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy <= rad * rad + 1 && !solid[row + x + dx]) {
            isEdge = true;
            break;
          }
        }
      }
      if (isEdge) {
        const p4 = idx * 4;
        od[p4] = br;
        od[p4 + 1] = bg;
        od[p4 + 2] = bb;
        od[p4 + 3] = 240;
      }
    }
  }
  octx.putImageData(outImg, 0, 0);

  return {
    url: outCanvas.toDataURL("image/png"),
    coordinates: [
      [lonMin, latMax],
      [lonMax, latMax],
      [lonMax, latMin],
      [lonMin, latMin],
    ],
  };
}

export class CartographicMapEngine {
  constructor(containerId, datasets, callbacks = {}) {
    this.containerId = containerId;
    this.datasets = datasets;
    this.onSelectFeature = callbacks.onSelectFeature || (() => {});
    this.onWmsStatus = callbacks.onWmsStatus || (() => {});

    this.state = {
      scale: "municipios",
      palette: "editorial",
      theme: "light",
      wmsEnabled: false,
      freeView: false,
      layers: {
        patricova: false,
        dana2024: true,
        danaAdam2026: true,
        discordancia: false,
        estaciones: false,
      },
      overlayOpacity: 0.65,
    };

    this.map = null;
    this.usingFallback2D = false;
    this.basemapFailed = false;
    this.wmsErrorCount = 0;
  }

  init() {
    return new Promise((resolve) => {
      const container = document.getElementById(this.containerId);
      const hasMapLibre = typeof window.maplibregl !== "undefined";
      let webglOk = false;
      try {
        const testCanvas = document.createElement("canvas");
        webglOk = Boolean(testCanvas.getContext("webgl2") || testCanvas.getContext("webgl"));
      } catch {
        webglOk = false;
      }

      if (!hasMapLibre || !webglOk) {
        this._initFallbackCanvas(container);
        resolve();
        return;
      }

      try {
        this.map = new window.maplibregl.Map({
          container: this.containerId,
          style: {
            version: 8,
            name: "PR2 Esri World Gray Canvas",
            sources: {},
            layers: [
              {
                id: "bg-sea",
                type: "background",
                paint: { "background-color": THEMES[this.state.theme].sea },
              },
            ],
          },
          center: HOME_CAMERA.center,
          zoom: HOME_CAMERA.zoom,
          minZoom: 6.2,
          maxZoom: 16.0,
          pitch: HOME_CAMERA.pitch,
          bearing: HOME_CAMERA.bearing,
          scrollZoom: false,
          attributionControl: false,
        });

        this.map.addControl(new window.maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
        this.map.addControl(new window.maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");

        this.map.on("error", (ev) => {
          const srcId = ev && ev.sourceId ? String(ev.sourceId) : "";
          if (srcId.includes("icv-wms")) {
            this.wmsErrorCount += 1;
            if (this.wmsErrorCount >= 1) {
              this.setWmsEnabled(false, "WMS ICV no disponible; base gris local activa.");
            }
          } else if (srcId.startsWith("src-basemap") && !this.basemapFailed) {
            this.basemapFailed = true;
            if (this.map.getLayer("lyr-mun-fill")) {
              this.map.setPaintProperty("lyr-mun-fill", "fill-opacity", 0.72);
            }
          }
        });

        this.map.on("load", () => {
          this._mountVectorLayers();
          this._mountBothThemes();
          this._syncThemeVisibility();
          this._bindInteractions();
          this.onWmsStatus("Esri World Gray Canvas con nombres de ciudades.");
          resolve();
        });
      } catch {
        this._initFallbackCanvas(container);
        resolve();
      }
    });
  }

  // Ambos temas se montan una sola vez para evitar race conditions de isStyleLoaded() al alternar rápido.
  _mountBothThemes() {
    const m = this.map;
    if (!m) return;

    const hasVectorBorder = Boolean(this.datasets.cvBorder);
    if (hasVectorBorder) {
      m.addSource("src-cv-border-vec", { type: "geojson", data: this.datasets.cvBorder });
    }

    ["light", "dark"].forEach((key) => {
      const bm = BASEMAPS[key];
      const vis = key === this.state.theme ? "visible" : "none";
      const borderColor = key === "dark" ? "#efece6" : "#1a1917";

      m.addSource(`src-basemap-${key}`, {
        type: "raster",
        tiles: bm.baseTiles,
        tileSize: 256,
        maxzoom: 16,
      });
      m.addLayer(
        {
          id: `lyr-basemap-${key}`,
          type: "raster",
          source: `src-basemap-${key}`,
          layout: { visibility: vis },
          paint: { "raster-opacity": 1.0, "raster-fade-duration": 0 },
        },
        "lyr-mun-fill"
      );

      // Mismo enfoque que leaflet::addPolygons(valencia, weight=3, fillOpacity=0): nitidez infinita a cualquier zoom.
      if (hasVectorBorder) {
        m.addLayer(
          {
            id: `lyr-cv-border-${key}`,
            type: "line",
            source: "src-cv-border-vec",
            layout: { visibility: vis, "line-join": "round", "line-cap": "round" },
            paint: {
              "line-color": borderColor,
              "line-width": 2.8,
              "line-opacity": 1.0,
            },
          },
          "lyr-estaciones"
        );
      } else {
        const imgInfo = buildCvOuterBorderDataUrl(this.datasets.municipios, borderColor);
        m.addSource(`src-cv-border-${key}`, {
          type: "image",
          url: imgInfo.url,
          coordinates: imgInfo.coordinates,
        });
        m.addLayer(
          {
            id: `lyr-cv-border-${key}`,
            type: "raster",
            source: `src-cv-border-${key}`,
            layout: { visibility: vis },
            paint: {
              "raster-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.96, 8.2, 0.92, 9.4, 0.0],
              "raster-resampling": "linear",
            },
          },
          "lyr-estaciones"
        );
      }

      m.addSource(`src-basemap-labels-${key}`, {
        type: "raster",
        tiles: bm.labelTiles,
        tileSize: 256,
        maxzoom: 16,
      });
      m.addLayer(
        {
          id: `lyr-basemap-labels-${key}`,
          type: "raster",
          source: `src-basemap-labels-${key}`,
          layout: { visibility: vis },
          paint: { "raster-opacity": 0.96, "raster-fade-duration": 0 },
        },
        "lyr-estaciones"
      );
    });
  }

  _syncThemeVisibility() {
    if (!this.map) return;
    const active = this.state.theme;
    ["light", "dark"].forEach((key) => {
      const vis = key === active ? "visible" : "none";
      [`lyr-basemap-${key}`, `lyr-basemap-labels-${key}`, `lyr-cv-border-${key}`].forEach((id) => {
        if (this.map.getLayer(id)) {
          this.map.setLayoutProperty(id, "visibility", vis);
        }
      });
    });
  }

  _mountVectorLayers() {
    const m = this.map;
    const t = THEMES[this.state.theme];
    const c = activeEventColors(this.state.palette, this.state.theme);

    m.addSource("src-municipios", { type: "geojson", data: this.datasets.municipios });
    m.addSource("src-secciones", { type: "geojson", data: this.datasets.secciones });
    m.addSource("src-patricova", { type: "geojson", data: this.datasets.patricova });
    m.addSource("src-eventos", { type: "geojson", data: this.datasets.eventos });
    m.addSource("src-estaciones", { type: "geojson", data: this.datasets.estaciones });

    // Capas interactivas transparentes (CERO rejilla de límites municipales)
    m.addLayer({
      id: "lyr-mun-fill",
      type: "fill",
      source: "src-municipios",
      paint: {
        "fill-color": t.landFallback,
        "fill-opacity": 0.01,
      },
    });
    m.addLayer({
      id: "lyr-sec-fill",
      type: "fill",
      source: "src-secciones",
      layout: { visibility: "none" },
      paint: {
        "fill-color": t.landFallback,
        "fill-opacity": 0.01,
      },
    });

    // PATRICOVA Oficial
    m.addLayer({
      id: "lyr-patricova-fill",
      type: "fill",
      source: "src-patricova",
      layout: { visibility: "none" },
      paint: {
        "fill-color": buildPatricovaColorExpression(this.state.palette),
        "fill-opacity": 0.48,
      },
    });
    m.addLayer({
      id: "lyr-patricova-line",
      type: "line",
      source: "src-patricova",
      layout: { visibility: "none" },
      paint: {
        "line-color": t.patricovaLine,
        "line-width": 1.0,
        "line-opacity": 0.72,
      },
    });

    // Huella DANA Oct 2024
    m.addLayer({
      id: "lyr-dana2024",
      type: "fill",
      source: "src-eventos",
      filter: ["==", ["get", "id_episodio"], "DANA_2024_OCT"],
      paint: {
        "fill-color": c.dana2024,
        "fill-opacity": 0.58,
        "fill-outline-color": c.dana2024,
      },
    });

    // Huella DANA Adam Oct 2026
    m.addLayer({
      id: "lyr-dana-adam-2026",
      type: "fill",
      source: "src-eventos",
      filter: ["==", ["get", "id_episodio"], "DANA_ADAM_2026_OCT"],
      paint: {
        "fill-color": c.danaAdam2026,
        "fill-opacity": 0.68,
        "fill-outline-color": c.danaAdam2026,
      },
    });

    // Discordancia Cartográfica (Fuera de PATRICOVA)
    m.addLayer({
      id: "lyr-discordancia",
      type: "fill",
      source: "src-eventos",
      filter: ["in", ["get", "id_episodio"], ["literal", ["DISCORDANCIA_2024", "DISCORDANCIA_ADAM_2026"]]],
      layout: { visibility: "none" },
      paint: {
        "fill-color": c.discordance,
        "fill-opacity": 0.80,
        "fill-outline-color": t.stationStroke,
      },
    });

    // Estaciones pluviométricas y calados SGRT
    m.addLayer({
      id: "lyr-estaciones",
      type: "circle",
      source: "src-estaciones",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["case", ["==", ["get", "tipo_punto"], "PLUVIOMETRO_VERIFICADO"], 5.8, 3.5],
        "circle-color": [
          "case",
          ["==", ["get", "id_episodio"], "DANA_ADAM_2026_OCT"],
          c.danaAdam2026,
          ["==", ["get", "id_episodio"], "DANA_2024_OCT"],
          c.dana2024,
          "#8c8c8c",
        ],
        "circle-stroke-color": t.stationStroke,
        "circle-stroke-width": 1.4,
      },
    });
  }

  _bindInteractions() {
    ["lyr-sec-fill", "lyr-mun-fill", "lyr-estaciones"].forEach((lyrId) => {
      this.map.on("mouseenter", lyrId, () => {
        this.map.getCanvas().style.cursor = "pointer";
      });
      this.map.on("mouseleave", lyrId, () => {
        this.map.getCanvas().style.cursor = "";
      });
      this.map.on("click", lyrId, (e) => {
        if (!e.features || !e.features.length) return;
        this.onSelectFeature(e.features[0].properties, lyrId === "lyr-estaciones" ? "station" : "unit");
      });
    });
  }

  _reapplyColors() {
    if (this.usingFallback2D) {
      this._renderFallbackCanvas();
      return;
    }
    if (!this.map || !this.map.getLayer("lyr-mun-fill")) return;
    const t = THEMES[this.state.theme];
    const c = activeEventColors(this.state.palette, this.state.theme);

    this.map.setPaintProperty("bg-sea", "background-color", t.sea);
    this.map.setPaintProperty("lyr-mun-fill", "fill-color", t.landFallback);
    this.map.setPaintProperty("lyr-sec-fill", "fill-color", t.landFallback);
    this.map.setPaintProperty("lyr-patricova-fill", "fill-color", buildPatricovaColorExpression(this.state.palette));
    this.map.setPaintProperty("lyr-patricova-line", "line-color", t.patricovaLine);
    this.map.setPaintProperty("lyr-dana2024", "fill-color", c.dana2024);
    this.map.setPaintProperty("lyr-dana2024", "fill-outline-color", c.dana2024);
    this.map.setPaintProperty("lyr-dana-adam-2026", "fill-color", c.danaAdam2026);
    this.map.setPaintProperty("lyr-dana-adam-2026", "fill-outline-color", c.danaAdam2026);
    this.map.setPaintProperty("lyr-discordancia", "fill-color", c.discordance);
    this.map.setPaintProperty("lyr-discordancia", "fill-outline-color", t.stationStroke);
    this.map.setPaintProperty("lyr-estaciones", "circle-stroke-color", t.stationStroke);
    this.map.setPaintProperty("lyr-estaciones", "circle-color", [
      "case",
      ["==", ["get", "id_episodio"], "DANA_ADAM_2026_OCT"],
      c.danaAdam2026,
      ["==", ["get", "id_episodio"], "DANA_2024_OCT"],
      c.dana2024,
      "#8c8c8c",
    ]);
  }

  setTheme(themeKey) {
    this.state.theme = themeKey === "dark" ? "dark" : "light";
    this._syncThemeVisibility();
    this._reapplyColors();
  }

  setPalette(paletteKey) {
    this.state.palette = paletteKey === "colorblind" ? "colorblind" : "editorial";
    this._reapplyColors();
  }

  setScale(scale) {
    this.state.scale = scale;
    if (this.usingFallback2D) {
      this._renderFallbackCanvas();
      return;
    }
    if (!this.map || !this.map.getLayer("lyr-sec-fill")) return;
    const showSec = scale === "secciones";
    this.map.setLayoutProperty("lyr-sec-fill", "visibility", showSec ? "visible" : "none");
  }

  setFreeView(enabled) {
    this.state.freeView = Boolean(enabled);
    if (!this.map) return;
    if (enabled) {
      this.map.scrollZoom.enable();
      this.map.dragRotate.enable();
      this.map.touchZoomRotate.enable();
    } else {
      this.map.scrollZoom.disable();
    }
  }

  resetView(targetCamera = HOME_CAMERA) {
    if (this.usingFallback2D) {
      this._renderFallbackCanvas();
      return;
    }
    if (!this.map) return;
    this.map.flyTo({
      center: targetCamera.center,
      zoom: targetCamera.zoom,
      pitch: 0,
      bearing: 0,
      duration: 900,
      essential: true,
    });
  }

  clearAllLayers() {
    this.setLayerVisibility({
      patricova: false,
      dana2024: false,
      danaAdam2026: false,
      discordancia: false,
      estaciones: false,
    });
    this.setWmsEnabled(false);
    this.setScale("municipios");
    this.setOverlayOpacity(0.65);
  }

  setLayerVisibility(partialLayers) {
    this.state.layers = { ...this.state.layers, ...partialLayers };
    if (this.usingFallback2D) {
      this._renderFallbackCanvas();
      return;
    }
    if (!this.map || !this.map.getLayer("lyr-patricova-fill")) return;
    const vis = (flag) => (flag ? "visible" : "none");
    this.map.setLayoutProperty("lyr-patricova-fill", "visibility", vis(this.state.layers.patricova));
    this.map.setLayoutProperty("lyr-patricova-line", "visibility", vis(this.state.layers.patricova));
    this.map.setLayoutProperty("lyr-dana2024", "visibility", vis(this.state.layers.dana2024));
    this.map.setLayoutProperty("lyr-dana-adam-2026", "visibility", vis(this.state.layers.danaAdam2026));
    this.map.setLayoutProperty("lyr-discordancia", "visibility", vis(this.state.layers.discordancia));
    this.map.setLayoutProperty("lyr-estaciones", "visibility", vis(this.state.layers.estaciones));
  }

  setOverlayOpacity(alpha) {
    this.state.overlayOpacity = alpha;
    if (this.usingFallback2D || !this.map || !this.map.getLayer("lyr-dana2024")) return;
    this.map.setPaintProperty("lyr-dana2024", "fill-opacity", alpha * 0.85);
    this.map.setPaintProperty("lyr-dana-adam-2026", "fill-opacity", alpha);
    this.map.setPaintProperty("lyr-discordancia", "fill-opacity", Math.min(0.92, alpha + 0.14));
  }

  setWmsEnabled(enabled, customMessage = null) {
    this.state.wmsEnabled = Boolean(enabled);
    if (this.usingFallback2D || !this.map) {
      this.onWmsStatus(customMessage || "Mapa base gris local activo.");
      return;
    }
    const srcId = "icv-wms-source";
    const lyrId = "icv-wms-layer";
    if (!enabled) {
      if (this.map.getLayer(lyrId)) this.map.removeLayer(lyrId);
      if (this.map.getSource(srcId)) this.map.removeSource(srcId);
      this.onWmsStatus(customMessage || "Esri World Gray Canvas con nombres de ciudades.");
      return;
    }
    this.wmsErrorCount = 0;
    if (!this.map.getSource(srcId)) {
      this.map.addSource(srcId, {
        type: "raster",
        tiles: [ICV_WMS_SERVICES.mapaBase.tileUrl],
        tileSize: 256,
      });
      this.map.addLayer(
        { id: lyrId, type: "raster", source: srcId, paint: { "raster-opacity": 0.55 } },
        "lyr-mun-fill"
      );
    }
    this.onWmsStatus("WMS ICV superpuesto (respaldo local si falla).");
  }

  applyChapterState(chapter) {
    this.setScale(chapter.scale);
    this.setLayerVisibility(chapter.layers);
    this.flyTo(chapter.camera);
  }

  flyTo(camera) {
    if (this.usingFallback2D) {
      this._renderFallbackCanvas();
      return;
    }
    if (!this.map) return;
    this.map.flyTo({
      center: camera.center,
      zoom: camera.zoom,
      pitch: camera.pitch ?? 0,
      bearing: camera.bearing ?? 0,
      duration: 1000,
      essential: true,
    });
  }

  _initFallbackCanvas(container) {
    this.usingFallback2D = true;
    container.innerHTML = "";
    const canvas = document.createElement("canvas");
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    container.appendChild(canvas);
    this._fbCanvas = canvas;
    this.onWmsStatus("Base vectorial local activa.");
    this._renderFallbackCanvas();
  }

  _renderFallbackCanvas() {
    const canvas = this._fbCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(600, Math.floor(rect.width));
    canvas.height = Math.max(420, Math.floor(rect.height));
    const ctx = canvas.getContext("2d");
    const t = THEMES[this.state.theme];

    ctx.fillStyle = t.sea;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const imgInfo = buildCvOuterBorderDataUrl(this.datasets.municipios, t.focalBorder);
    const img = new Image();
    img.onload = () => {
      const s = Math.min((canvas.width - 40) / img.width, (canvas.height - 40) / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    };
    img.src = imgInfo.url;
  }
}
