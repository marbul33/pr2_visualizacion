/**
 * Rasterizador Z-buffer propio para la maqueta 3D (DEM 64x48 -> 144x108 bicúbico).
 * Optimizado para hardware modesto: colores/normales precomputados, proyección sin GC,
 * culling de caras traseras, rAF coalescing y escala adaptativa durante el arrastre.
 */

// Yaw rotado +PI para orientar las laderas hacia el espectador; exageración fija mínima (1.2×).
const DEFAULT_VIEW = { yaw: Math.PI - 0.26, pitch: 0.60, zoom: 1.04, exag: 1.2 };

function cubicHermite(p0, p1, p2, p3, t) {
  const a = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3;
  const b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
  const c = -0.5 * p0 + 0.5 * p2;
  return a * t * t * t + b * t * t + c * t + p1;
}

function sampleGridClamped(grid, nx, ny, x, y) {
  const cx = x < 0 ? 0 : x >= nx ? nx - 1 : x;
  const cy = y < 0 ? 0 : y >= ny ? ny - 1 : y;
  return grid[cy * nx + cx];
}

function bicubicSample(grid, nx, ny, u, v) {
  const x = u * (nx - 1);
  const y = v * (ny - 1);
  const ix = x | 0;
  const iy = y | 0;
  const fx = x - ix;
  const fy = y - iy;

  const r0 = cubicHermite(
    sampleGridClamped(grid, nx, ny, ix - 1, iy - 1),
    sampleGridClamped(grid, nx, ny, ix, iy - 1),
    sampleGridClamped(grid, nx, ny, ix + 1, iy - 1),
    sampleGridClamped(grid, nx, ny, ix + 2, iy - 1),
    fx
  );
  const r1 = cubicHermite(
    sampleGridClamped(grid, nx, ny, ix - 1, iy),
    sampleGridClamped(grid, nx, ny, ix, iy),
    sampleGridClamped(grid, nx, ny, ix + 1, iy),
    sampleGridClamped(grid, nx, ny, ix + 2, iy),
    fx
  );
  const r2 = cubicHermite(
    sampleGridClamped(grid, nx, ny, ix - 1, iy + 1),
    sampleGridClamped(grid, nx, ny, ix, iy + 1),
    sampleGridClamped(grid, nx, ny, ix + 1, iy + 1),
    sampleGridClamped(grid, nx, ny, ix + 2, iy + 1),
    fx
  );
  const r3 = cubicHermite(
    sampleGridClamped(grid, nx, ny, ix - 1, iy + 2),
    sampleGridClamped(grid, nx, ny, ix, iy + 2),
    sampleGridClamped(grid, nx, ny, ix + 1, iy + 2),
    sampleGridClamped(grid, nx, ny, ix + 2, iy + 2),
    fx
  );
  return cubicHermite(r0, r1, r2, r3, fy);
}

function ringBBox(ring) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i][0], y = ring[i][1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

function pointInRing(lon, lat, ring, bbox) {
  if (lon < bbox[0] || lon > bbox[2] || lat < bbox[1] || lat > bbox[3]) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function compileGeometry(geom) {
  if (!geom) return [];
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
  return polys.map((rings) => ({
    outer: rings[0],
    outerBox: ringBBox(rings[0]),
    holes: rings.slice(1).map((r) => ({ ring: r, box: ringBBox(r) })),
  }));
}

function pointInCompiled(lon, lat, compiled) {
  for (let p = 0; p < compiled.length; p++) {
    const poly = compiled[p];
    if (!pointInRing(lon, lat, poly.outer, poly.outerBox)) continue;
    let inHole = false;
    for (let h = 0; h < poly.holes.length; h++) {
      if (pointInRing(lon, lat, poly.holes[h].ring, poly.holes[h].box)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

function hypsometricColor(elevM, isDark) {
  if (elevM <= 0.5) return isDark ? [26, 56, 78] : [132, 180, 206];
  const stops = isDark
    ? [[0, 58, 82, 68], [40, 74, 96, 72], [150, 108, 114, 80], [360, 138, 126, 94], [620, 168, 156, 130], [960, 210, 202, 188]]
    : [[0, 176, 198, 150], [30, 158, 186, 128], [140, 192, 186, 126], [340, 212, 182, 132], [600, 218, 202, 174], [960, 244, 240, 232]];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (elevM >= a[0] && elevM <= b[0]) {
      const t = (elevM - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3]];
}

const LANDMARKS = [
  { name: "Oliva", lon: -0.119, lat: 38.919, elev: 28, peak: false },
  { name: "Pego", lon: -0.118, lat: 38.842, elev: 82, peak: false },
  { name: "Els Poblets", lon: 0.016, lat: 38.849, elev: 12, peak: false },
  { name: "Jávea / Xàbia", lon: 0.163, lat: 38.789, elev: 20, peak: false },
  { name: "Montgó · 753 m", lon: 0.131, lat: 38.807, elev: 753, peak: true },
  { name: "Segària · 508 m", lon: -0.018, lat: 38.831, elev: 508, peak: true },
  { name: "Vall d'Ebo", lon: -0.160, lat: 38.805, elev: 520, peak: true },
];

export class Relief3DEngine {
  constructor(canvasId, reliefData, eventosGeojson = null, callbacks = {}) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
    this.raw = reliefData;
    this.onAnnounce = callbacks.onAnnounce || (() => {});

    this.state = {
      yaw: DEFAULT_VIEW.yaw,
      pitch: DEFAULT_VIEW.pitch,
      zoom: DEFAULT_VIEW.zoom,
      exag: DEFAULT_VIEW.exag,
      showFlood: true,
      theme: "light",
      palette: "editorial",
    };

    this.dragging = false;
    this.interacting = false;
    this.lastMouse = { x: 0, y: 0 };
    this._off = document.createElement("canvas");
    this._offCtx = this._off.getContext("2d");
    this._rafPending = false;
    this._settleTimer = null;
    this._visible = false;

    this._buildSmoothGrid(eventosGeojson);
    this._bakeFaceColors();
  }

  _buildSmoothGrid(eventosGeojson) {
    if (!this.raw) return;
    const { nx: rnx, ny: rny, elevations_m: rawElevs, bbox } = this.raw;
    const [lonMin, latMin, lonMax, latMax] = bbox;

    const nx = 144;
    const ny = 108;
    const total = nx * ny;
    const elevs = new Float32Array(total);
    const flood = new Uint8Array(total);
    const nxcArr = new Float32Array(nx);
    const nycArr = new Float32Array(ny);

    let compiledAdam = [];
    if (eventosGeojson && eventosGeojson.features) {
      const f = eventosGeojson.features.find(
        (ft) => ft.properties && ft.properties.id_episodio === "DANA_ADAM_2026_OCT"
      );
      if (f) compiledAdam = compileGeometry(f.geometry);
    }

    for (let i = 0; i < nx; i++) nxcArr[i] = (i / (nx - 1)) * 2 - 1;
    for (let j = 0; j < ny; j++) {
      const v = j / (ny - 1);
      nycArr[j] = v * 2 - 1;
      const lat = latMin + v * (latMax - latMin);
      for (let i = 0; i < nx; i++) {
        const u = i / (nx - 1);
        const lon = lonMin + u * (lonMax - lonMin);
        const idx = j * nx + i;
        const z = bicubicSample(rawElevs, rnx, rny, u, v);
        elevs[idx] = z > 0.2 ? z : 0;
        if (compiledAdam.length && pointInCompiled(lon, lat, compiledAdam)) {
          flood[idx] = 1;
        }
      }
    }

    const smoothed = new Float32Array(elevs);
    for (let pass = 0; pass < 2; pass++) {
      const src = pass === 0 ? elevs : smoothed;
      const dst = pass === 0 ? smoothed : elevs;
      for (let j = 1; j < ny - 1; j++) {
        const row = j * nx;
        for (let i = 1; i < nx - 1; i++) {
          const idx = row + i;
          dst[idx] = src[idx] <= 0.5
            ? 0
            : (src[idx] * 4 + src[idx - 1] + src[idx + 1] + src[idx - nx] + src[idx + nx]) * 0.125;
        }
      }
    }

    this.grid = { nx, ny, elevs, flood, bbox, nxcArr, nycArr };
    this._sx = new Float32Array(total);
    this._sy = new Float32Array(total);
    this._sd = new Float32Array(total);
    this._faceColors = new Uint32Array((nx - 1) * (ny - 1));
    this._projOut = { sx: 0, sy: 0, depth: 0 };
  }

  // Precomputa color empaquetado ABGR + iluminación Lambert una sola vez (no en cada frame de giro).
  _bakeFaceColors() {
    if (!this.grid) return;
    const { nx, ny, elevs, flood } = this.grid;
    const isDark = this.state.theme === "dark";
    const showFlood = this.state.showFlood;
    const lx = 0.56, ly = -0.44, lz = 0.70;
    const exagScale = 0.045 * this.state.exag;
    const fc = this._faceColors;
    const cols = nx - 1;

    for (let j = 0; j < ny - 1; j++) {
      const rOff = j * nx;
      for (let i = 0; i < cols; i++) {
        const i00 = rOff + i;
        const i10 = i00 + 1;
        const i01 = i00 + nx;
        const i11 = i01 + 1;

        const z00 = elevs[i00], z10 = elevs[i10], z01 = elevs[i01], z11 = elevs[i11];
        const avgZ = (z00 + z10 + z01 + z11) * 0.25;

        const dzdx = (z10 - z00 + z11 - z01) * exagScale;
        const dzdy = (z01 - z00 + z11 - z10) * exagScale;
        const invLen = 1.0 / (Math.hypot(-dzdx, -dzdy, 1.0) || 1.0);
        const diff = Math.max(0, (-dzdx * lx - dzdy * ly + lz) * invLen);
        const shade = avgZ <= 0.5 ? (isDark ? 0.88 : 0.96) : 0.44 + 0.68 * diff;

        let [r, g, b] = hypsometricColor(avgZ, isDark);
        if (avgZ > 15 && Math.abs((avgZ % 150) - 75) > 72.5) {
          r *= 0.92; g *= 0.92; b *= 0.92;
        }
        if (showFlood && (flood[i00] | flood[i10] | flood[i01] | flood[i11])) {
          const isCb = this.state.palette === "colorblind";
          const fr = isDark ? (isCb ? 240 : 232) : (isCb ? 214 : 196);
          const fg = isDark ? (isCb ? 180 : 164) : (isCb ? 143 : 108);
          const fb = isDark ? (isCb ? 41 : 72) : (isCb ? 0 : 20);
          r = r * 0.25 + fr * 0.75;
          g = g * 0.25 + fg * 0.75;
          b = b * 0.25 + fb * 0.75;
        }

        const ri = Math.min(255, Math.max(0, (r * shade) | 0));
        const gi = Math.min(255, Math.max(0, (g * shade) | 0));
        const bi = Math.min(255, Math.max(0, (b * shade) | 0));
        fc[j * cols + i] = (255 << 24) | (bi << 16) | (gi << 8) | ri;
      }
    }
  }

  init() {
    if (!this.canvas || !this.ctx || !this.grid) return;
    this._bindEvents();
    this._allocBuffers(false);

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) => {
          const vis = entries.some((e) => e.isIntersecting);
          if (vis && !this._visible) {
            this._visible = true;
            this.resize();
          } else {
            this._visible = vis;
          }
        },
        { rootMargin: "240px 0px" }
      );
      io.observe(this.canvas);
    } else {
      this._visible = true;
      this.resize();
    }

    let resizeTimer;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (this._visible) this.resize();
      }, 120);
    });
  }

  _allocBuffers(lowRes) {
    if (!this.width || !this.height) return;
    const cap = lowRes ? 500 : 820;
    const rw = Math.min(cap, Math.max(260, this.width));
    const rh = Math.max(180, Math.round(rw * (this.height / this.width)));
    if (this.rw === rw && this.rh === rh && this._img) return;
    this.rw = rw;
    this.rh = rh;
    this._off.width = rw;
    this._off.height = rh;
    this._img = this._offCtx.createImageData(rw, rh);
    this._pix = new Uint32Array(this._img.data.buffer);
    this._zbuf = new Float32Array(rw * rh);
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(420, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._allocBuffers(this.interacting);
    this._scheduleRender();
  }

  _scheduleRender(isInteractive = false) {
    if (isInteractive) {
      this.interacting = true;
      this._allocBuffers(true);
      clearTimeout(this._settleTimer);
      this._settleTimer = setTimeout(() => {
        this.interacting = false;
        this._allocBuffers(false);
        this._scheduleRender(false);
      }, 130);
    }
    if (this._rafPending) return;
    this._rafPending = true;
    requestAnimationFrame(() => {
      this._rafPending = false;
      this.render();
    });
  }

  setTheme(theme) {
    this.state.theme = theme === "dark" ? "dark" : "light";
    this._bakeFaceColors();
    if (this._visible) this._scheduleRender(false);
  }

  setPalette(palette) {
    this.state.palette = palette === "colorblind" ? "colorblind" : "editorial";
    this._bakeFaceColors();
    if (this._visible) this._scheduleRender(false);
  }

  setShowFlood(flag) {
    this.state.showFlood = Boolean(flag);
    this._bakeFaceColors();
    this._scheduleRender(false);
  }

  setExaggeration(val) {
    this.state.exag = Number(val);
    this._bakeFaceColors();
    this._scheduleRender(false);
  }

  resetView() {
    this.state.yaw = DEFAULT_VIEW.yaw;
    this.state.pitch = DEFAULT_VIEW.pitch;
    this.state.zoom = DEFAULT_VIEW.zoom;
    this.state.exag = DEFAULT_VIEW.exag;
    this._scheduleRender(false);
    this.onAnnounce("Maqueta 3D centrada.");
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
      this.state.yaw += dx * 0.007;
      this.state.pitch = Math.max(0.26, Math.min(1.22, this.state.pitch + dy * 0.006));
      this._scheduleRender(true);
    });

    this.canvas.addEventListener("pointerup", (e) => {
      this.dragging = false;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // noop
      }
    });

    this.canvas.addEventListener("dblclick", () => this.resetView());

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.09 : 0.92;
        this.state.zoom = Math.max(0.7, Math.min(2.15, this.state.zoom * factor));
        this._scheduleRender(true);
      },
      { passive: false }
    );

    this.canvas.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); this.state.yaw -= 0.12; this._scheduleRender(true); }
      else if (e.key === "ArrowRight") { e.preventDefault(); this.state.yaw += 0.12; this._scheduleRender(true); }
      else if (e.key === "ArrowUp") { e.preventDefault(); this.state.pitch = Math.min(1.22, this.state.pitch + 0.08); this._scheduleRender(true); }
      else if (e.key === "ArrowDown") { e.preventDefault(); this.state.pitch = Math.max(0.26, this.state.pitch - 0.08); this._scheduleRender(true); }
      else if (e.key === "+" || e.key === "=") { e.preventDefault(); this.state.zoom = Math.min(2.15, this.state.zoom + 0.1); this._scheduleRender(true); }
      else if (e.key === "-") { e.preventDefault(); this.state.zoom = Math.max(0.7, this.state.zoom - 0.1); this._scheduleRender(true); }
      else if (e.key.toLowerCase() === "r") { e.preventDefault(); this.resetView(); }
    });
  }

  _projectInto(nxc, nyc, zMeters, w, h, cy, sy, cp, sp, baseScale, zFactor, out) {
    const x = nxc * 1.24;
    const y = nyc * 0.88;
    const z = zMeters * zFactor;

    const rx = x * cy - y * sy;
    const ry = x * sy + y * cy;
    const py = ry * sp + z * cp;
    const depth = -ry * cp + z * sp;
    const scale = (baseScale * 3.8) / (3.8 - depth * 0.45);

    out.sx = w * 0.5 + rx * scale;
    out.sy = h * 0.59 - py * scale;
    out.depth = depth;
  }

  _rasterizeTri(x0, y0, z0, x1, y1, z1, x2, y2, z2, packed) {
    const rw = this.rw;
    const rh = this.rh;
    const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (denom > -1e-4 && denom < 1e-4) return;
    const invD = 1.0 / denom;

    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(rw - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(rh - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;

    const pix = this._pix;
    const zbuf = this._zbuf;
    const w0x = y1 - y2, w0y = x2 - x1;
    const w1x = y2 - y0, w1y = x0 - x2;

    for (let py = minY; py <= maxY; py++) {
      const cy = py + 0.5;
      let idx = py * rw + minX;
      for (let px = minX; px <= maxX; px++) {
        const cx = px + 0.5;
        const a = (w0x * (cx - x2) + w0y * (cy - y2)) * invD;
        if (a < -0.002) { idx++; continue; }
        const bv = (w1x * (cx - x2) + w1y * (cy - y2)) * invD;
        if (bv < -0.002) { idx++; continue; }
        const c = 1.0 - a - bv;
        if (c < -0.002) { idx++; continue; }
        const z = a * z0 + bv * z1 + c * z2;
        if (z > zbuf[idx]) {
          zbuf[idx] = z;
          pix[idx] = packed;
        }
        idx++;
      }
    }
  }

  render() {
    const ctx = this.ctx;
    if (!ctx || !this.grid || !this._img || !this.width || !this.height) return;

    const isDark = this.state.theme === "dark";
    const { nx, ny, elevs, bbox, nxcArr, nycArr } = this.grid;
    const [lonMin, latMin, lonMax, latMax] = bbox;
    const baseDepthM = -105.0;

    const cy = Math.cos(this.state.yaw);
    const sy = Math.sin(this.state.yaw);
    const cp = Math.cos(this.state.pitch);
    const sp = Math.sin(this.state.pitch);
    const zFactor = (0.42 * this.state.exag) / 950.0;
    const rw = this.rw, rh = this.rh;
    const baseScaleOff = Math.min(rw, rh) * 0.43 * this.state.zoom;
    const baseScaleMain = Math.min(this.width, this.height) * 0.43 * this.state.zoom;

    // Fondo estudio limpio
    const bgGrad = ctx.createRadialGradient(
      this.width * 0.5, this.height * 0.42, this.width * 0.08,
      this.width * 0.5, this.height * 0.5, this.width * 0.68
    );
    if (isDark) {
      bgGrad.addColorStop(0, "#232830");
      bgGrad.addColorStop(1, "#111418");
    } else {
      bgGrad.addColorStop(0, "#fbfaf6");
      bgGrad.addColorStop(1, "#e7e2d7");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Sombra suave sin ctx.filter blur (mucho más rápida en GPUs integradas).
    const out = this._projOut;
    const shadowPts = [];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v]) => {
      this._projectInto(u, v, baseDepthM, this.width, this.height, cy, sy, cp, sp, baseScaleMain, zFactor, out);
      shadowPts.push([out.sx, out.sy]);
    });
    const shColor = isDark ? "rgba(0,0,0,0.16)" : "rgba(40,35,28,0.06)";
    ctx.fillStyle = shColor;
    for (const pad of [18, 12, 6]) {
      ctx.beginPath();
      ctx.moveTo(shadowPts[0][0], shadowPts[0][1] + pad);
      ctx.lineTo(shadowPts[1][0], shadowPts[1][1] + pad);
      ctx.lineTo(shadowPts[2][0], shadowPts[2][1] + pad);
      ctx.lineTo(shadowPts[3][0], shadowPts[3][1] + pad);
      ctx.closePath();
      ctx.fill();
    }

    // Proyección vectorizada sin crear objetos por vértice
    const sxArr = this._sx, syArr = this._sy, sdArr = this._sd;
    for (let j = 0; j < ny; j++) {
      const y = nycArr[j] * 0.88;
      const rOff = j * nx;
      for (let i = 0; i < nx; i++) {
        const idx = rOff + i;
        const x = nxcArr[i] * 1.24;
        const z = elevs[idx] * zFactor;
        const rx = x * cy - y * sy;
        const ry = x * sy + y * cy;
        const py = ry * sp + z * cp;
        const depth = -ry * cp + z * sp;
        const scale = (baseScaleOff * 3.8) / (3.8 - depth * 0.45);
        sxArr[idx] = rw * 0.5 + rx * scale;
        syArr[idx] = rh * 0.59 - py * scale;
        sdArr[idx] = depth;
      }
    }

    this._pix.fill(0);
    this._zbuf.fill(-1e9);

    const fc = this._faceColors;
    const cols = nx - 1;
    for (let j = 0; j < ny - 1; j++) {
      const rOff = j * nx;
      const fOff = j * cols;
      for (let i = 0; i < cols; i++) {
        const i00 = rOff + i, i10 = i00 + 1, i01 = i00 + nx, i11 = i01 + 1;
        const packed = fc[fOff + i];
        this._rasterizeTri(sxArr[i00], syArr[i00], sdArr[i00], sxArr[i10], syArr[i10], sdArr[i10], sxArr[i11], syArr[i11], sdArr[i11], packed);
        this._rasterizeTri(sxArr[i00], syArr[i00], sdArr[i00], sxArr[i11], syArr[i11], sdArr[i11], sxArr[i01], syArr[i01], sdArr[i01], packed);
      }
    }

    const pack = (r, g, b) => (255 << 24) | (b << 16) | (g << 8) | r;
    const wS = isDark ? pack(48, 44, 40) : pack(132, 118, 102);
    const wN = isDark ? pack(34, 31, 28) : pack(102, 92, 78);
    const wW = isDark ? pack(60, 55, 48) : pack(152, 138, 118);
    const wE = isDark ? pack(38, 46, 56) : pack(108, 136, 154);

    const bA = { sx: 0, sy: 0, depth: 0 };
    const bB = { sx: 0, sy: 0, depth: 0 };
    const addWall = (iA, iB, uA, vA, uB, vB, packed) => {
      this._projectInto(uA, vA, baseDepthM, rw, rh, cy, sy, cp, sp, baseScaleOff, zFactor, bA);
      this._projectInto(uB, vB, baseDepthM, rw, rh, cy, sy, cp, sp, baseScaleOff, zFactor, bB);
      this._rasterizeTri(sxArr[iA], syArr[iA], sdArr[iA], sxArr[iB], syArr[iB], sdArr[iB], bB.sx, bB.sy, bB.depth, packed);
      this._rasterizeTri(sxArr[iA], syArr[iA], sdArr[iA], bB.sx, bB.sy, bB.depth, bA.sx, bA.sy, bA.depth, packed);
    };

    for (let i = 0; i < nx - 1; i++) {
      const u0 = nxcArr[i], u1 = nxcArr[i + 1];
      addWall(i, i + 1, u0, -1, u1, -1, wS);
      addWall((ny - 1) * nx + i, (ny - 1) * nx + i + 1, u0, 1, u1, 1, wN);
    }
    for (let j = 0; j < ny - 1; j++) {
      const v0 = nycArr[j], v1 = nycArr[j + 1];
      addWall(j * nx, (j + 1) * nx, -1, v0, -1, v1, wW);
      addWall(j * nx + (nx - 1), (j + 1) * nx + (nx - 1), 1, v0, 1, v1, wE);
    }

    this._offCtx.putImageData(this._img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = this.interacting ? "medium" : "high";
    ctx.drawImage(this._off, 0, 0, this.width, this.height);

    // Etiquetas vectoriales limpias
    const stemColor = isDark ? "rgba(239,236,230,0.72)" : "rgba(26,25,23,0.60)";
    const tagBg = isDark ? "rgba(22,26,31,0.90)" : "rgba(255,254,250,0.94)";
    const tagInk = isDark ? "#efece6" : "#1a1917";
    const tagBorder = isDark ? "#58606d" : "#b8b0a1";

    ctx.textAlign = "center";
    const pBase = { sx: 0, sy: 0, depth: 0 };
    const pTop = { sx: 0, sy: 0, depth: 0 };
    for (let k = 0; k < LANDMARKS.length; k++) {
      const lm = LANDMARKS[k];
      const nxc = ((lm.lon - lonMin) / (lonMax - lonMin)) * 2 - 1;
      const nyc = ((lm.lat - latMin) / (latMax - latMin)) * 2 - 1;
      this._projectInto(nxc, nyc, lm.elev, this.width, this.height, cy, sy, cp, sp, baseScaleMain, zFactor, pBase);
      this._projectInto(nxc, nyc, lm.elev + (lm.peak ? 170 : 220), this.width, this.height, cy, sy, cp, sp, baseScaleMain, zFactor, pTop);

      ctx.beginPath();
      ctx.moveTo(pBase.sx, pBase.sy);
      ctx.lineTo(pTop.sx, pTop.sy);
      ctx.strokeStyle = stemColor;
      ctx.lineWidth = 1.05;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pBase.sx, pBase.sy, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = lm.peak ? tagInk : (isDark ? "#e3a148" : "#c26d15");
      ctx.fill();

      ctx.font = lm.peak
        ? 'italic 12px "Times New Roman", Times, Georgia, serif'
        : '700 12.5px "Times New Roman", Times, Georgia, serif';
      const tw = ctx.measureText(lm.name).width + 12;
      ctx.fillStyle = tagBg;
      ctx.fillRect(pTop.sx - tw * 0.5, pTop.sy - 17, tw, 19);
      ctx.strokeStyle = tagBorder;
      ctx.lineWidth = 0.7;
      ctx.strokeRect(pTop.sx - tw * 0.5, pTop.sy - 17, tw, 19);
      ctx.fillStyle = tagInk;
      ctx.fillText(lm.name, pTop.sx, pTop.sy - 4);
    }
  }
}
