/**
 * Motor MapLibre GL JS con mapa base Esri Gray Canvas, contorno exterior CV,
 * capas vectoriales y pop-ups habilitados solo en Vista libre.
 */

import { BASEMAPS, HOME_CAMERA, PALETTES, THEMES } from "./config.js";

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

// Centroide de cada municipio (anillo exterior mayor) para etiquetas vectoriales SDF nítidas a cualquier DPI.
function buildCityPointsGeoJson(municipiosGeojson) {
  const ringArea = (ring) => {
    let sum = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    }
    return Math.abs(sum * 0.5);
  };

  const ringCentroid = (ring) => {
    let sx = 0, sy = 0, area = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const [x0, y0] = ring[i];
      const [x1, y1] = ring[i + 1];
      const f = x0 * y1 - x1 * y0;
      sx += (x0 + x1) * f;
      sy += (y0 + y1) * f;
      area += f;
    }
    if (Math.abs(area) < 1e-9) return ring[0] || [0, 0];
    return [sx / (3 * area), sy / (3 * area)];
  };

  const features = [];
  municipiosGeojson.features.forEach((f) => {
    const g = f.geometry;
    if (!g) return;
    let bestRing = null;
    let bestArea = -1;
    const scan = (ring) => {
      const a = ringArea(ring);
      if (a > bestArea) {
        bestArea = a;
        bestRing = ring;
      }
    };
    if (g.type === "Polygon" && g.coordinates[0]) scan(g.coordinates[0]);
    else if (g.type === "MultiPolygon") g.coordinates.forEach((p) => p[0] && scan(p[0]));
    if (!bestRing) return;

    features.push({
      type: "Feature",
      properties: {
        municipio: f.properties.municipio,
        pob_total_hab: Number(f.properties.pob_total_hab || 0),
        eje_focal: Boolean(f.properties.eje_focal),
      },
      geometry: { type: "Point", coordinates: ringCentroid(bestRing) },
    });
  });

  return { type: "FeatureCollection", features };
}

// Extrae el contorno exterior vectorial de la CV con marching squares en Mercator (cero líneas internas, nítido a cualquier zoom).
function buildCvOuterBorderGeoJson(municipiosGeojson) {
  const lonMin = -1.58, lonMax = 0.58;
  const latMin = 37.80, latMax = 40.84;
  const mercY = (lat) => Math.asinh(Math.tan((lat * Math.PI) / 180));
  const myMin = mercY(latMin);
  const myMax = mercY(latMax);

  const w = 720;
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

  // Cierra micro-rendijas entre municipios antes de extraer el perímetro.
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

  const toLonLat = (gx, gy) => [
    lonMin + (gx / w) * (lonMax - lonMin),
    (Math.atan(Math.sinh(myMax - (gy / h) * (myMax - myMin))) * 180) / Math.PI,
  ];

  const lines = [];
  for (let y = 0; y < h - 1; y++) {
    const row = y * w;
    for (let x = 0; x < w - 1; x++) {
      const tl = solid[row + x];
      const tr = solid[row + x + 1];
      const br = solid[row + w + x + 1];
      const bl = solid[row + w + x];
      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (code === 0 || code === 15) continue;

      const T = [x + 0.5, y];
      const R = [x + 1, y + 0.5];
      const B = [x + 0.5, y + 1];
      const L = [x, y + 0.5];

      const pushSeg = (a, b) => lines.push([toLonLat(a[0], a[1]), toLonLat(b[0], b[1])]);

      switch (code) {
        case 1: pushSeg(L, B); break;
        case 2: pushSeg(B, R); break;
        case 3: pushSeg(L, R); break;
        case 4: pushSeg(T, R); break;
        case 5: pushSeg(L, T); pushSeg(B, R); break;
        case 6: pushSeg(T, B); break;
        case 7: pushSeg(L, T); break;
        case 8: pushSeg(L, T); break;
        case 9: pushSeg(T, B); break;
        case 10: pushSeg(T, R); pushSeg(L, B); break;
        case 11: pushSeg(T, R); break;
        case 12: pushSeg(L, R); break;
        case 13: pushSeg(B, R); break;
        case 14: pushSeg(L, B); break;
      }
    }
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { nombre: "Comunitat Valenciana" },
        geometry: { type: "MultiLineString", coordinates: lines },
      },
    ],
  };
}

export class CartographicMapEngine {
  constructor(containerId, datasets, callbacks = {}) {
    this.containerId = containerId;
    this.datasets = datasets;
    this.onSelectFeature = callbacks.onSelectFeature || (() => {});

    this.state = {
      scale: "municipios",
      palette: "editorial",
      theme: "light",
      freeView: false,
      layers: {
        patricova: false,
        dana2024: true,
        danaAdam2026: true,
        discordancia: false,
        estaciones: false,
        municipios: false,
      },
      overlayOpacity: 0.65,
    };

    this.map = null;
    this.popup = null;
    this.usingFallback2D = false;
    this.basemapFailed = false;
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
            glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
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
          antialias: false,
          fadeDuration: 120,
          maxTileCacheSize: 48,
          refreshExpiredTiles: false,
          attributionControl: false,
        });

        this.map.addControl(new window.maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
        this.map.addControl(new window.maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-left");

        this.map.on("error", (ev) => {
          const srcId = ev && ev.sourceId ? String(ev.sourceId) : "";
          if (srcId.startsWith("src-basemap") && !this.basemapFailed) {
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

    // Usa contorno oficial disuelto si existe; si no, extrae contorno vectorial continuo con marching squares.
    const borderGeoJson = this.datasets.cvBorder || buildCvOuterBorderGeoJson(this.datasets.municipios);
    m.addSource("src-cv-border-vec", { type: "geojson", data: borderGeoJson });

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
    });

    // Etiquetas vectoriales HD (nativas WebGL SDF) por niveles de población con minzoom nativo.
    const labelColor = this.state.theme === "dark" ? "#f4f1ea" : "#1a1917";
    const haloColor = this.state.theme === "dark" ? "rgba(18, 22, 27, 0.92)" : "rgba(255, 255, 255, 0.94)";

    m.addSource("src-city-labels", {
      type: "geojson",
      data: buildCityPointsGeoJson(this.datasets.municipios),
    });

    const addCityTier = (id, filter, minzoom, font, sizeExpr, haloWidth, sortKey) => {
      m.addLayer({
        id,
        type: "symbol",
        source: "src-city-labels",
        minzoom,
        filter,
        layout: {
          "text-field": ["get", "municipio"],
          "text-font": [font],
          "text-size": sizeExpr,
          "symbol-sort-key": sortKey,
          "text-padding": 4,
          "text-max-width": 8,
        },
        paint: {
          "text-color": labelColor,
          "text-halo-color": haloColor,
          "text-halo-width": haloWidth,
          "text-halo-blur": 0.35,
        },
      });
    };

    const pobSort = ["-", 0, ["get", "pob_total_hab"]];
    addCityTier(
      "lyr-city-tier1",
      ["all", ["!=", ["get", "eje_focal"], true], [">=", ["get", "pob_total_hab"], 45000]],
      6,
      "Noto Sans Regular",
      ["interpolate", ["linear"], ["zoom"], 6.8, 11, 9.5, 12.5, 12, 14],
      1.8,
      pobSort
    );
    addCityTier(
      "lyr-city-tier2",
      ["all", ["!=", ["get", "eje_focal"], true], [">=", ["get", "pob_total_hab"], 15000], ["<", ["get", "pob_total_hab"], 45000]],
      8.2,
      "Noto Sans Regular",
      ["interpolate", ["linear"], ["zoom"], 8.2, 10.5, 11, 12, 13, 13.5],
      1.7,
      pobSort
    );
    addCityTier(
      "lyr-city-tier3",
      ["all", ["!=", ["get", "eje_focal"], true], ["<", ["get", "pob_total_hab"], 15000]],
      9.8,
      "Noto Sans Regular",
      ["interpolate", ["linear"], ["zoom"], 9.8, 10, 12, 11.5, 14, 13],
      1.6,
      pobSort
    );
    addCityTier(
      "lyr-city-labels-focal",
      ["==", ["get", "eje_focal"], true],
      6,
      "Noto Sans Bold",
      ["interpolate", ["linear"], ["zoom"], 7, 11.5, 10, 13, 12.5, 15],
      2.1,
      -10000000
    );
  }

  _syncThemeVisibility() {
    if (!this.map) return;
    const active = this.state.theme;
    ["light", "dark"].forEach((key) => {
      const vis = key === active ? "visible" : "none";
      [`lyr-basemap-${key}`, `lyr-cv-border-${key}`].forEach((id) => {
        if (this.map.getLayer(id)) {
          this.map.setLayoutProperty(id, "visibility", vis);
        }
      });
    });

    const labelColor = active === "dark" ? "#f4f1ea" : "#1a1917";
    const haloColor = active === "dark" ? "rgba(18, 22, 27, 0.92)" : "rgba(255, 255, 255, 0.94)";
    ["lyr-city-tier1", "lyr-city-tier2", "lyr-city-tier3", "lyr-city-labels-focal"].forEach((id) => {
      if (this.map.getLayer(id)) {
        this.map.setPaintProperty(id, "text-color", labelColor);
        this.map.setPaintProperty(id, "text-halo-color", haloColor);
      }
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

    // Hit-testing poligonal transparente (el contorno municipal es opcional vía lyr-mun-line)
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

    // Límites municipales (capa opcional en Vista libre para facilitar la selección)
    m.addLayer({
      id: "lyr-mun-line",
      type: "line",
      source: "src-municipios",
      layout: { visibility: "none", "line-join": "round" },
      paint: {
        "line-color": t.landBorder,
        "line-width": ["interpolate", ["linear"], ["zoom"], 6.5, 0.55, 10, 0.95, 13, 1.35],
        "line-opacity": 0.85,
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
    const queryPriorityLayers = () => {
      const candidates = [];
      if (this.state.layers.estaciones && this.map.getLayer("lyr-estaciones")) candidates.push("lyr-estaciones");
      if (this.state.scale === "secciones" && this.map.getLayer("lyr-sec-fill")) candidates.push("lyr-sec-fill");
      if (this.map.getLayer("lyr-mun-fill")) candidates.push("lyr-mun-fill");
      return candidates;
    };

    this.map.on("mousemove", (e) => {
      if (!this.state.freeView) {
        this.map.getCanvas().style.cursor = "";
        return;
      }
      const hits = this.map.queryRenderedFeatures(e.point, { layers: queryPriorityLayers() });
      this.map.getCanvas().style.cursor = hits.length ? "pointer" : "";
    });

    this.map.on("click", (e) => {
      if (!this.state.freeView) return;
      const hits = this.map.queryRenderedFeatures(e.point, { layers: queryPriorityLayers() });
      if (!hits.length) {
        this.closePopup();
        return;
      }
      const top = hits[0];
      const kind =
        top.layer.id === "lyr-estaciones"
          ? "station"
          : top.layer.id === "lyr-sec-fill"
            ? "section"
            : "municipality";
      this.onSelectFeature(top.properties, kind, e.lngLat);
    });
  }

  showPopup(lngLat, html) {
    if (!this.map || !this.state.freeView || !window.maplibregl) return;
    this.closePopup();
    this.popup = new window.maplibregl.Popup({
      closeButton: true,
      closeOnClick: false,
      maxWidth: "310px",
      className: "map-popup",
      offset: 10,
    })
      .setLngLat(lngLat)
      .setHTML(html)
      .addTo(this.map);
  }

  closePopup() {
    if (this.popup) {
      this.popup.remove();
      this.popup = null;
    }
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
    this.map.setPaintProperty("lyr-mun-line", "line-color", t.landBorder);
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
    if (this.state.scale === scale && !this.usingFallback2D) return;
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
      this.closePopup();
      this.map.getCanvas().style.cursor = "";
      this.map.scrollZoom.disable();
    }
  }

  resetView(targetCamera = HOME_CAMERA, instant = false) {
    if (this.usingFallback2D) {
      this._renderFallbackCanvas();
      return;
    }
    if (!this.map) return;
    if (instant) {
      this.map.jumpTo({
        center: targetCamera.center,
        zoom: targetCamera.zoom,
        pitch: 0,
        bearing: 0,
      });
      return;
    }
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
    this.closePopup();
    this.setLayerVisibility({
      patricova: false,
      dana2024: false,
      danaAdam2026: false,
      discordancia: false,
      estaciones: false,
      municipios: false,
    });
    this.setScale("municipios");
    this.setOverlayOpacity(0.65);
  }

  setLayerVisibility(partialLayers) {
    const prev = this.state.layers;
    this.state.layers = { ...prev, ...partialLayers };
    if (this.usingFallback2D) {
      this._renderFallbackCanvas();
      return;
    }
    if (!this.map || !this.map.getLayer("lyr-patricova-fill")) return;
    const setVis = (layerId, key) => {
      if (this.state.layers[key] === prev[key]) return;
      this.map.setLayoutProperty(layerId, "visibility", this.state.layers[key] ? "visible" : "none");
    };
    setVis("lyr-patricova-fill", "patricova");
    setVis("lyr-patricova-line", "patricova");
    setVis("lyr-dana2024", "dana2024");
    setVis("lyr-dana-adam-2026", "danaAdam2026");
    setVis("lyr-discordancia", "discordancia");
    setVis("lyr-estaciones", "estaciones");
    setVis("lyr-mun-line", "municipios");
  }

  setOverlayOpacity(alpha) {
    this.state.overlayOpacity = alpha;
    if (this.usingFallback2D || !this.map || !this.map.getLayer("lyr-dana2024")) return;
    this.map.setPaintProperty("lyr-dana2024", "fill-opacity", alpha * 0.85);
    this.map.setPaintProperty("lyr-dana-adam-2026", "fill-opacity", alpha);
    this.map.setPaintProperty("lyr-discordancia", "fill-opacity", Math.min(0.92, alpha + 0.14));
  }

  applyChapterState(chapter) {
    this.setScale(chapter.scale);
    this.setLayerVisibility({ municipios: false, ...chapter.layers });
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

    const border = this.datasets.cvBorder || buildCvOuterBorderGeoJson(this.datasets.municipios);
    const bbox = [-1.58, 37.80, 0.58, 40.84];
    const [x0, y0, x1, y1] = bbox;
    const s = Math.min((canvas.width - 40) / (x1 - x0), (canvas.height - 40) / (y1 - y0));
    const ox = (canvas.width - (x1 - x0) * s) / 2;
    const oy = (canvas.height - (y1 - y0) * s) / 2;
    ctx.strokeStyle = t.focalBorder;
    ctx.lineWidth = 2.4;
    border.features.forEach((f) => {
      const g = f.geometry;
      const drawLine = (pts) => {
        ctx.beginPath();
        pts.forEach((pt, i) => {
          const px = ox + (pt[0] - x0) * s;
          const py = canvas.height - (oy + (pt[1] - y0) * s);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      };
      if (g.type === "MultiLineString") g.coordinates.forEach(drawLine);
      else if (g.type === "Polygon") g.coordinates.forEach(drawLine);
      else if (g.type === "MultiPolygon") g.coordinates.forEach((p) => p.forEach(drawLine));
    });
  }
}
