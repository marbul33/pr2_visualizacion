/**
 * Escena 3D de Relieve Topográfico (Terrarium / Copernicus DEM) + Columnas de Datos.
 * Estética de atlas editorial adaptada automáticamente a modo Claro y modo Oscuro.
 */

import { PALETTES } from "./config.js";

const PRESETS_3D = {
  anfiteatro: { yaw: -0.62, pitch: 0.54, zoom: 1.05, exag: 2.2, label: "Anfiteatro La Safor – Marina Alta" },
  marjal: { yaw: -0.35, pitch: 0.62, zoom: 1.32, exag: 2.7, label: "Marjal Pego-Oliva" },
  girona: { yaw: -0.88, pitch: 0.58, zoom: 1.28, exag: 2.5, label: "Río Girona – Els Poblets" },
  montgo: { yaw: -1.18, pitch: 0.50, zoom: 1.24, exag: 2.1, label: "Montgó – Jávea/Xàbia" },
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
      palette: "editorial",
      theme: "light",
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
    this.height = Math.max(400, Math.floor(rect.height));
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
    this.state.palette = palette === "colorblind" ? "colorblind" : "editorial";
    this.render();
  }

  setTheme(theme) {
    this.state.theme = theme === "dark" ? "dark" : "light";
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
    this.onAnnounce(`Vista 3D: ${p.label}.`);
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
    const x = nxCoord * 1.18;
    const y = nyCoord * 0.86;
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
    const scale = Math.min(this.width, this.height) * 0.44 * this.state.zoom * persp;
    return {
      sx: this.width * 0.5 + rx * scale,
      sy: this.height * 0.57 - py * scale,
      depth: pz,
    };
  }

  _terrainColor(elevM) {
    if (this.state.theme === "dark") {
      if (elevM <= 0.5) return "#16202a";
      if (elevM < 12) return "#242c34";
      if (elevM < 65) return "#2f363d";
      if (elevM < 220) return "#3d4246";
      if (elevM < 480) return "#4f5354";
      return "#6a6c68";
    }
    // Tema claro: tintas suaves de mapa físico impreso
    if (elevM <= 0.5) return "#dce7ee";
    if (elevM < 12) return "#ede9df";
    if (elevM < 65) return "#e2dccd";
    if (elevM < 220) return "#d3cab6";
    if (elevM < 480) return "#c0b59e";
    return "#a99c83";
  }

  _metricColor(val, maxVal) {
    const pal = (PALETTES[this.state.palette] || PALETTES.editorial)[this.state.theme].choropleth;
    const ratio = Math.max(0, Math.min(0.999, val / Math.max(maxVal, 1)));
    return pal[Math.min(pal.length - 1, Math.floor(ratio * pal.length))];
  }

  render() {
    const ctx = this.ctx;
    if (!ctx || !this.data) return;

    const isDark = this.state.theme === "dark";
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = isDark ? "#191d22" : "#ffffff";
    ctx.fillRect(0, 0, this.width, this.height);

    const { nx, ny, elevations_m: elevs, bbox, columns = [], landmarks = [] } = this.data;
    const [lonMin, latMin, lonMax, latMax] = bbox;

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

    const quads = [];
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const p00 = pts[j][i];
        const p10 = pts[j][i + 1];
        const p11 = pts[j + 1][i + 1];
        const p01 = pts[j + 1][i];
        quads.push({
          p00, p10, p11, p01,
          avgDepth: (p00.depth + p10.depth + p11.depth + p01.depth) * 0.25,
          avgZ: (p00.z + p10.z + p11.z + p01.z) * 0.25,
        });
      }
    }
    quads.sort((a, b) => a.avgDepth - b.avgDepth);

    const meshLine = isDark ? "rgba(255,255,255,0.06)" : "rgba(60,55,45,0.10)";
    for (const q of quads) {
      ctx.beginPath();
      ctx.moveTo(q.p00.sx, q.p00.sy);
      ctx.lineTo(q.p10.sx, q.p10.sy);
      ctx.lineTo(q.p11.sx, q.p11.sy);
      ctx.lineTo(q.p01.sx, q.p01.sy);
      ctx.closePath();
      ctx.fillStyle = this._terrainColor(q.avgZ);
      ctx.fill();
      ctx.strokeStyle = meshLine;
      ctx.lineWidth = 0.4;
      ctx.stroke();
    }

    const metricKey = this.state.metric;
    const maxVal = METRIC_MAX[metricKey] || 100;
    const drawCols = columns.map((c) => {
      const nxc = ((c.lon - lonMin) / (lonMax - lonMin)) * 2 - 1;
      const nyc = ((c.lat - latMin) / (latMax - latMin)) * 2 - 1;
      const val = Number(c[metricKey] || 0);
      const colHeightM = (val / maxVal) * 480.0;
      const base = this._project(nxc, nyc, c.altitud_m);
      const top = this._project(nxc, nyc, c.altitud_m + colHeightM);
      return { raw: c, val, base, top, depth: base.depth };
    });
    drawCols.sort((a, b) => a.depth - b.depth);

    const strokeOutline = isDark ? "#191d22" : "#ffffff";
    this.projectedColumns = [];
    for (const item of drawCols) {
      const color = this._metricColor(item.val, maxVal);
      const isSelected = this.selectedId === item.raw.id_unidad;
      const barW = item.raw.eje_focal ? 5.5 : 3.0;

      ctx.beginPath();
      ctx.moveTo(item.base.sx, item.base.sy);
      ctx.lineTo(item.top.sx, item.top.sy);
      ctx.strokeStyle = color;
      ctx.lineWidth = isSelected ? barW + 2.5 : barW;
      ctx.lineCap = "round";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(item.top.sx, item.top.sy, isSelected ? 4.8 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? (isDark ? "#efece6" : "#1a1917") : color;
      ctx.fill();
      ctx.strokeStyle = strokeOutline;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      this.projectedColumns.push({ tx: item.top.sx, ty: item.top.sy, raw: item.raw });
    }

    ctx.font = 'italic 12px "Times New Roman", Times, Georgia, serif';
    ctx.textAlign = "center";
    const labelBg = isDark ? "rgba(25,29,34,0.85)" : "rgba(255,254,250,0.88)";
    const labelInk = isDark ? "#efece6" : "#1a1917";
    const labelRule = isDark ? "#4a515d" : "#bfb8aa";

    for (const lm of landmarks) {
      const nxc = ((lm.lon - lonMin) / (lonMax - lonMin)) * 2 - 1;
      const nyc = ((lm.lat - latMin) / (latMax - latMin)) * 2 - 1;
      const p = this._project(nxc, nyc, lm.elev_m + 50);
      const w = ctx.measureText(lm.name).width + 12;
      ctx.fillStyle = labelBg;
      ctx.fillRect(p.sx - w / 2, p.sy - 15, w, 18);
      ctx.strokeStyle = labelRule;
      ctx.lineWidth = 0.7;
      ctx.strokeRect(p.sx - w / 2, p.sy - 15, w, 18);
      ctx.fillStyle = labelInk;
      ctx.fillText(lm.name, p.sx, p.sy - 2);
    }
  }
}
