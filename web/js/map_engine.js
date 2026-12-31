/**
 * Motor Cartográfico MapLibre GL JS (vendorizado en ./vendor/maplibre/)
 * con soporte de modo claro / oscuro, paleta editorial y daltonismo,
 * capa WMS ICV opcional con circuit-breaker y fallback Canvas2D.
 */

import { ICV_WMS_SERVICES, METRICS_CATALOG, PALETTES, THEMES } from "./config.js";

function activeColors(paletteKey, themeKey) {
  const pal = PALETTES[paletteKey] || PALETTES.editorial;
  return pal[themeKey] || pal.light;
}

function buildFillColorExpression(metricKey, paletteKey, themeKey) {
  const spec = METRICS_CATALOG[metricKey] || METRICS_CATALOG.indice_ivsi;
  const colors = activeColors(paletteKey, themeKey).choropleth;
  const expr = ["interpolate", ["linear"], ["coalesce", ["to-number", ["get", metricKey]], 0]];
  spec.stops.forEach((stopVal, idx) => {
    expr.push(stopVal, colors[Math.min(idx, colors.length - 1)]);
  });
  return expr;
}

function buildPatricovaColorExpression(paletteKey, themeKey) {
  const p = activeColors(paletteKey, themeKey).patricova;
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

export class CartographicMapEngine {
  constructor(containerId, datasets, callbacks = {}) {
    this.containerId = containerId;
    this.datasets = datasets;
    this.onSelectFeature = callbacks.onSelectFeature || (() => {});
    this.onWmsStatus = callbacks.onWmsStatus || (() => {});

    this.state = {
      scale: "municipios",
      metric: "sup_dana_2024_ha",
      palette: "editorial",
      theme: "light",
      wmsEnabled: false,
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
            name: "PR2 Atlas Editorial",
            sources: {},
            layers: [
              {
                id: "bg-sea",
                type: "background",
                paint: { "background-color": THEMES[this.state.theme].sea },
              },
            ],
          },
          center: [-0.55, 39.28],
          zoom: 7.45,
          minZoom: 6.4,
          maxZoom: 15.5,
          pitch: 0,
          bearing: 0,
          scrollZoom: false,
          attributionControl: false,
        });

        this.map.addControl(new window.maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

        this.map.on("error", (ev) => {
          const srcId = ev && ev.sourceId ? String(ev.sourceId) : "";
          if (srcId.includes("icv-wms")) {
            this.wmsErrorCount += 1;
            if (this.wmsErrorCount >= 1) {
              this.setWmsEnabled(false, "WMS ICV no disponible; base local activa.");
            }
          }
        });

        this.map.on("load", () => {
          this._mountVectorLayers();
          this._bindInteractions();
          this.onWmsStatus("Base vectorial local activa.");
          resolve();
        });
      } catch {
        this._initFallbackCanvas(container);
        resolve();
      }
    });
  }

  _mountVectorLayers() {
    const m = this.map;
    const t = THEMES[this.state.theme];
    const c = activeColors(this.state.palette, this.state.theme);

    m.addSource("src-municipios", { type: "geojson", data: this.datasets.municipios });
    m.addSource("src-secciones", { type: "geojson", data: this.datasets.secciones });
    m.addSource("src-patricova", { type: "geojson", data: this.datasets.patricova });
    m.addSource("src-eventos", { type: "geojson", data: this.datasets.eventos });
    m.addSource("src-estaciones", { type: "geojson", data: this.datasets.estaciones });

    m.addLayer({
      id: "lyr-mun-fill",
      type: "fill",
      source: "src-municipios",
      paint: {
        "fill-color": buildFillColorExpression(this.state.metric, this.state.palette, this.state.theme),
        "fill-opacity": 0.92,
      },
    });
    m.addLayer({
      id: "lyr-mun-line",
      type: "line",
      source: "src-municipios",
      paint: {
        "line-color": ["case", ["==", ["get", "eje_focal"], true], t.focalBorder, t.landBorder],
        "line-width": ["case", ["==", ["get", "eje_focal"], true], 1.6, 0.45],
      },
    });

    m.addLayer({
      id: "lyr-sec-fill",
      type: "fill",
      source: "src-secciones",
      layout: { visibility: "none" },
      paint: {
        "fill-color": buildFillColorExpression(this.state.metric, this.state.palette, this.state.theme),
        "fill-opacity": 0.92,
      },
    });
    m.addLayer({
      id: "lyr-sec-line",
      type: "line",
      source: "src-secciones",
      layout: { visibility: "none" },
      paint: {
        "line-color": ["case", ["==", ["get", "eje_focal"], true], t.focalBorder, t.secBorder],
        "line-width": ["case", ["==", ["get", "eje_focal"], true], 1.0, 0.4],
      },
    });

    m.addLayer({
      id: "lyr-patricova-fill",
      type: "fill",
      source: "src-patricova",
      layout: { visibility: "none" },
      paint: {
        "fill-color": buildPatricovaColorExpression(this.state.palette, this.state.theme),
        "fill-opacity": 0.36,
      },
    });
    m.addLayer({
      id: "lyr-patricova-line",
      type: "line",
      source: "src-patricova",
      layout: { visibility: "none" },
      paint: {
        "line-color": t.patricovaLine,
        "line-width": 0.65,
        "line-opacity": 0.55,
      },
    });

    m.addLayer({
      id: "lyr-dana2024",
      type: "fill",
      source: "src-eventos",
      filter: ["==", ["get", "id_episodio"], "DANA_2024_OCT"],
      paint: {
        "fill-color": c.dana2024,
        "fill-opacity": 0.56,
        "fill-outline-color": c.dana2024,
      },
    });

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

    m.addLayer({
      id: "lyr-discordancia",
      type: "fill",
      source: "src-eventos",
      filter: ["in", ["get", "id_episodio"], ["literal", ["DISCORDANCIA_2024", "DISCORDANCIA_ADAM_2026"]]],
      layout: { visibility: "none" },
      paint: {
        "fill-color": c.discordance,
        "fill-opacity": 0.78,
        "fill-outline-color": t.stationStroke,
      },
    });

    m.addLayer({
      id: "lyr-estaciones",
      type: "circle",
      source: "src-estaciones",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["case", ["==", ["get", "tipo_punto"], "PLUVIOMETRO_VERIFICADO"], 5.5, 3.2],
        "circle-color": [
          "case",
          ["==", ["get", "id_episodio"], "DANA_ADAM_2026_OCT"],
          c.danaAdam2026,
          ["==", ["get", "id_episodio"], "DANA_2024_OCT"],
          c.dana2024,
          "#8c8c8c",
        ],
        "circle-stroke-color": t.stationStroke,
        "circle-stroke-width": 1.3,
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
    const c = activeColors(this.state.palette, this.state.theme);
    const expr = buildFillColorExpression(this.state.metric, this.state.palette, this.state.theme);

    this.map.setPaintProperty("bg-sea", "background-color", t.sea);
    this.map.setPaintProperty("lyr-mun-fill", "fill-color", expr);
    this.map.setPaintProperty("lyr-mun-line", "line-color", ["case", ["==", ["get", "eje_focal"], true], t.focalBorder, t.landBorder]);
    this.map.setPaintProperty("lyr-sec-fill", "fill-color", expr);
    this.map.setPaintProperty("lyr-sec-line", "line-color", ["case", ["==", ["get", "eje_focal"], true], t.focalBorder, t.secBorder]);
    this.map.setPaintProperty("lyr-patricova-fill", "fill-color", buildPatricovaColorExpression(this.state.palette, this.state.theme));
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
    this._reapplyColors();
  }

  setPalette(paletteKey) {
    this.state.palette = paletteKey === "colorblind" ? "colorblind" : "editorial";
    this._reapplyColors();
  }

  setMetric(metricKey) {
    this.state.metric = metricKey;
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
    this.map.setLayoutProperty("lyr-sec-line", "visibility", showSec ? "visible" : "none");
    this.map.setPaintProperty("lyr-mun-fill", "fill-opacity", showSec ? 0.35 : 0.92);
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
      this.onWmsStatus(customMessage || "Base vectorial local activa.");
      return;
    }
    const srcId = "icv-wms-source";
    const lyrId = "icv-wms-layer";
    if (!enabled) {
      if (this.map.getLayer(lyrId)) this.map.removeLayer(lyrId);
      if (this.map.getSource(srcId)) this.map.removeSource(srcId);
      this.onWmsStatus(customMessage || "Base vectorial local activa.");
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
        { id: lyrId, type: "raster", source: srcId, paint: { "raster-opacity": 0.45 } },
        "lyr-mun-fill"
      );
    }
    this.onWmsStatus("WMS ICV conectado (con respaldo local).");
  }

  applyChapterState(chapter) {
    this.setScale(chapter.scale);
    this.setMetric(chapter.metric);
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
      duration: 1050,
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
    this.onWmsStatus("Base vectorial Canvas2D local activa.");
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
    const pal = activeColors(this.state.palette, this.state.theme).choropleth;

    ctx.fillStyle = t.sea;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const fc = this.state.scale === "secciones" ? this.datasets.secciones : this.datasets.municipios;
    const bbox = this.state.scale === "secciones" ? [-0.25, 38.71, 0.27, 38.98] : [-1.55, 37.84, 0.55, 40.82];
    const [x0, y0, x1, y1] = bbox;
    const pad = 28;
    const s = Math.min((canvas.width - pad * 2) / (x1 - x0), (canvas.height - pad * 2) / (y1 - y0));
    const ox = (canvas.width - (x1 - x0) * s) / 2;
    const oy = (canvas.height - (y1 - y0) * s) / 2;
    const proj = ([lon, lat]) => [ox + (lon - x0) * s, canvas.height - (oy + (lat - y0) * s)];

    const stops = (METRICS_CATALOG[this.state.metric] || METRICS_CATALOG.indice_ivsi).stops;
    fc.features.forEach((f) => {
      const val = Number(f.properties[this.state.metric] || 0);
      let cIdx = 0;
      stops.forEach((st, i) => {
        if (val >= st) cIdx = i;
      });
      ctx.fillStyle = pal[Math.min(cIdx, pal.length - 1)];
      ctx.strokeStyle = t.landBorder;
      ctx.lineWidth = 0.6;
      const drawPoly = (rings) => {
        ctx.beginPath();
        rings.forEach((ring) => {
          ring.forEach((pt, idx) => {
            const [px, py] = proj(pt);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.closePath();
        });
        ctx.fill();
        ctx.stroke();
      };
      if (f.geometry.type === "Polygon") drawPoly(f.geometry.coordinates);
      else if (f.geometry.type === "MultiPolygon") f.geometry.coordinates.forEach(drawPoly);
    });
  }
}
