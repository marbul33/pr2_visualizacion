/**
 * Motor 3D Complementario de Relieve Topográfico + Prismas de Datos (PR2).
 *
 * Renderiza la malla real de elevación DEM (64x48 nodos, Terrarium/Copernicus DEM,
 * cota máx. 945 m) del anfiteatro La Safor – La Marina Alta (Oliva, Pego, Els Poblets,
 * Jávea/Xàbia, Segària, Vall d'Ebo y Montgó) superponiendo columnas 3D extruidas que
 * codifican la métrica seleccionada (`indice_ivsi`, `tasa_discordancia_cartografica_pct`
 * o `pob_expuesta_estimada_hab`).
 *
 * Controles accesibles: arrastre con ratón/táctil + teclado (Flechas rotar/inclinar, +/- zoom).
 */

import { PALETTES } from "./config.js";

const PRESETS_3D = {
  anfiteatro: { yaw: -0.62, pitch: 0.54, zoom: 1.05, exag: 2.3, label: "Anfiteatro completo La Safor – Marina Alta" },
  marjal: { yaw: -0.35, pitch: 0.62, zoom: 1.32, exag: 2.8, label: "Marjal Pego-Oliva y Sierra de Mostalla" },
  girona: { yaw: -0.88, pitch: 0.58, zoom: 1.28, exag: 2.6, label: "Embudo del Río Girona → Els Poblets" },
  montgo: { yaw: -1.18, pitch: 0.50, zoom: 1.25, exag: 2.2, label: "Macizo del Montgó (753 m) y Jávea/Xàbia" },
};

const METRIC_MAX = {
  indice_ivsi: 100,
  tasa_discordancia_cartografica_pct: 100,
  pob_expuesta_estimada_hab: 2800,
};

export class Relief3DEngine {
  constructor(canvasId, reliefData, callbacks = {}) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    this.data = reliefData;
    this.onAnnounce = callbacks.onAnnounce || (() => {});
    this.onSelectColumn = callbacks.onSelectColumn || (() => {});

    this.state = {
      yaw: PRESETS_3D.anfiteatro.yaw,
      pitch: PRESETS_3D.anfiteatro.pitch,
      zoom: PRESETS_3D.anfiteatro.zoom,
      exag: PRESETS_3D.anfiteatro.exag,
      metric: "indice_ivsi",
      palette: "scientific",
    };

    this.projectedColumns = [];
    this.dragging = false;
    this.lastMouse = { x: 0, y: 0 };
    this.selectedId = null;
  }

  init() {
    if (!this.canvas || !this.ctx || !this.data) return;
    this._bindEvents();
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(460, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  }

  setMetric(metric) {
    this.state.metric = metric;
    this.render();
  }

  setPalette(palette) {
    this.state.palette = palette;
    this.render();
  }

  setExaggeration(val) {
    this.state.exag = Number(val);
    this.render();
  }

  applyPreset(key) {
    const p = PRESETS_3D[key] || PRESETS_3D.anfiteatro;
    this.state.yaw = p.yaw;
    this.state.pitch = p.pitch;
    this.state.zoom = p.zoom;
    this.state.exag = p.exag;
    this.render();
    this.onAnnounce(`Escena 3D centrada en: ${p.label}.`);
  }

  _bindEvents() {
    this.canvas.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.lastMouse = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastMouse.x;
      const dy = e.clientY - this.lastMouse.y;
      this.lastMouse = { x: e.clientX, y: e.clientY };
      this.state.yaw += dx * 0.008;
      this.state.pitch = Math.max(0.22, Math.min(1.25, this.state.pitch + dy * 0.006));
      this.render();
    });

    this.canvas.addEventListener("pointerup", (e) => {
      this.dragging = false;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // noop
      }
    });

    this.canvas.addEventListener("click", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let hit = null;
      let bestDist = 18;
      for (const col of this.projectedColumns) {
        const d = Math.hypot(col.tx - mx, col.ty - my);
        if (d < bestDist) {
          bestDist = d;
          hit = col.raw;
        }
      }
      if (hit) {
        this.selectedId = hit.id_unidad;
        this.onSelectColumn(hit);
        this.render();
      }
    });

    this.canvas.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        this.state.yaw -= 0.12;
        this.render();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        this.state.yaw += 0.12;
        this.render();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        this.state.pitch = Math.min(1.25, this.state.pitch + 0.08);
        this.render();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        this.state.pitch = Math.max(0.22, this.state.pitch - 0.08);
        this.render();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        this.state.zoom = Math.min(1.9, this.state.zoom + 0.1);
        this.render();
      } else if (e.key === "-") {
        e.preventDefault();
        this.state.zoom = Math.max(0.7, this.state.zoom - 0.1);
        this.render();
      }
    });
  }

  _project(nxCoord, nyCoord, elevM) {
    // Coordenadas normalizadas [-1, 1] x [-1, 1] con z proporcional a elevM
    const x = nxCoord * 1.15;
    const y = nyCoord * 0.85;
    const z = (elevM / 950.0) * 0.34 * this.state.exag;

    const cy = Math.cos(this.state.yaw);
    const sy = Math.sin(this.state.yaw);
    const rx = x * cy - y * sy;
    const ry = x * sy + y * cy;

    const cp = Math.cos(this.state.pitch);
    const sp = Math.sin(this.state.pitch);
    const py = ry * cp - z * sp;
    const pz = ry * sp + z * cp;

    const persp = 3.2 / (3.2 - pz * 0.55);
    const scale = Math.min(this.width, this.height) * 0.42 * this.state.zoom * persp;
    return {
      sx: this.width * 0.5 + rx * scale,
      sy: this.height * 0.56 - py * scale,
      depth: pz,
    };
  }

  _terrainColor(elevM) {
    if (elevM <= 0.5) return "#0c243d"; // Mediterráneo
    if (elevM < 12) return "#1b3b4b";   // Marjal / Llanura litoral inundable
    if (elevM < 65) return "#274c56";   // Piedemonte / Abanico aluvial
    if (elevM < 220) return "#3d5a58";  // Laderas bajas
    if (elevM < 480) return "#5b6d62";  // Sierras medias (Segària)
    return "#8a8f84";                   // Cumbres (Montgó / Vall d'Ebo)
  }

  _metricColor(val, maxVal) {
    const pal = PALETTES[this.state.palette].choropleth;
    const ratio = Math.max(0, Math.min(0.999, val / Math.max(maxVal, 1)));
    return pal[Math.floor(ratio * pal.length)];
  }

  render() {
    const ctx = this.ctx;
    if (!ctx || !this.data) return;

    ctx.clearRect(0, 0, this.width, this.height);

    const { nx, ny, elevations_m: elevs, bbox, columns = [], landmarks = [] } = this.data;
    const [lonMin, latMin, lonMax, latMax] = bbox;

    // 1. Preproyectar malla DEM (submuestreada paso 1 para nitidez fluida a 60fps)
    const pts = new Array(ny);
    for (let j = 0; j < ny; j++) {
      pts[j] = new Array(nx);
      const nyc = (j / (ny - 1)) * 2 - 1;
      for (let i = 0; i < nx; i++) {
        const nxc = (i / (nx - 1)) * 2 - 1;
        const z = elevs[j * nx + i];
        pts[j][i] = { ...this._project(nxc, nyc, z), z };
      }
    }

    // 2. Construir quads del terreno ordenados por profundidad (Painter's Algorithm)
    const quads = [];
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const p00 = pts[j][i];
        const p10 = pts[j][i + 1];
        const p11 = pts[j + 1][i + 1];
        const p01 = pts[j + 1][i];
        const avgDepth = (p00.depth + p10.depth + p11.depth + p01.depth) * 0.25;
        const avgZ = (p00.z + p10.z + p11.z + p01.z) * 0.25;
        quads.push({ p00, p10, p11, p01, avgDepth, avgZ });
      }
    }
    quads.sort((a, b) => a.avgDepth - b.avgDepth);

    for (const q of quads) {
      ctx.beginPath();
      ctx.moveTo(q.p00.sx, q.p00.sy);
      ctx.lineTo(q.p10.sx, q.p10.sy);
      ctx.lineTo(q.p11.sx, q.p11.sy);
      ctx.lineTo(q.p01.sx, q.p01.sy);
      ctx.closePath();
      ctx.fillStyle = this._terrainColor(q.avgZ);
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
      ctx.lineWidth = 0.45;
      ctx.stroke();
    }

    // 3. Columnas 3D extruidas codificando la métrica seleccionada
    const metricKey = this.state.metric;
    const maxVal = METRIC_MAX[metricKey] || 100;
    const drawCols = columns.map((c) => {
      const nxc = ((c.lon - lonMin) / (lonMax - lonMin)) * 2 - 1;
      const nyc = ((c.lat - latMin) / (latMax - latMin)) * 2 - 1;
      const val = Number(c[metricKey] || 0);
      const colHeightM = (val / maxVal) * 520.0;
      const base = this._project(nxc, nyc, c.altitud_m);
      const top = this._project(nxc, nyc, c.altitud_m + colHeightM);
      return { raw: c, val, base, top, depth: base.depth };
    });
    drawCols.sort((a, b) => a.depth - b.depth);

    this.projectedColumns = [];
    for (const item of drawCols) {
      const color = this._metricColor(item.val, maxVal);
      const isSelected = this.selectedId === item.raw.id_unidad;
      const barW = item.raw.eje_focal ? 6.5 : 3.5;

      ctx.beginPath();
      ctx.moveTo(item.base.sx, item.base.sy);
      ctx.lineTo(item.top.sx, item.top.sy);
      ctx.strokeStyle = color;
      ctx.lineWidth = isSelected ? barW + 3 : barW;
      ctx.lineCap = "round";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(item.top.sx, item.top.sy, isSelected ? 5.2 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? "#ffffff" : color;
      ctx.fill();
      ctx.strokeStyle = "#04101a";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      this.projectedColumns.push({
        tx: item.top.sx,
        ty: item.top.sy,
        raw: item.raw,
      });
    }

    // 4. Etiquetas orográficas y municipales de referencia
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    for (const lm of landmarks) {
      const nxc = ((lm.lon - lonMin) / (lonMax - lonMin)) * 2 - 1;
      const nyc = ((lm.lat - latMin) / (latMax - latMin)) * 2 - 1;
      const p = this._project(nxc, nyc, lm.elev_m + 45);
      const textW = ctx.measureText(lm.name).width + 10;
      ctx.fillStyle = "rgba(8, 16, 28, 0.84)";
      ctx.fillRect(p.sx - textW / 2, p.sy - 15, textW, 17);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      ctx.lineWidth = 0.8;
      ctx.strokeRect(p.sx - textW / 2, p.sy - 15, textW, 17);
      ctx.fillStyle = "#f1f5f9";
      ctx.fillText(lm.name, p.sx, p.sy - 3);
    }
  }
}
