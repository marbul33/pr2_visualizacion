/**
 * Relieve 3D de alta resolución estilo Rayshader (rasterizador Z-buffer propio en ImageData).
 *
 * - Upsampling suave del DEM real (64×48 -> 160×120) con suavizado de gradiente (sin aspecto pixelado).
 * - Sombreado direccional suave por vértice (sol dorado NO + luz difusa de cielo + brillo suave en mar).
 * - Bloque sólido tipo maqueta con paredes de corte geológico estratificadas y sombra suave.
 * - Z-buffer de precisión float32: cero costuras, cero superposiciones, giro fluido.
 * - Huella real de la DANA Adam 2026 proyectada directamente sobre la superficie.
 * - Doble clic o tecla R para centrar la maqueta.
 */

// Girado 180° respecto a la vista anterior (-0.26 + Math.PI) para ver las laderas desde el lado correcto
const DEFAULT_VIEW = { yaw: Math.PI - 0.26, pitch: 0.60, zoom: 1.04, exag: 2.35 };

function cubicHermite(p0, p1, p2, p3, t) {
  const a = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3;
  const b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
  const c = -0.5 * p0 + 0.5 * p2;
  const d = p1;
  return a * t * t * t + b * t * t + c * t + d;
}

function sampleGridClamped(grid, nx, ny, x, y) {
  const cx = Math.max(0, Math.min(nx - 1, x));
  const cy = Math.max(0, Math.min(ny - 1, y));
  return grid[cy * nx + cx];
}

function bicubicSample(grid, nx, ny, u, v) {
  const x = u * (nx - 1);
  const y = v * (ny - 1);
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  const rowVals = new Float32Array(4);
  for (let m = -1; m <= 2; m++) {
    rowVals[m + 1] = cubicHermite(
      sampleGridClamped(grid, nx, ny, ix - 1, iy + m),
      sampleGridClamped(grid, nx, ny, ix, iy + m),
      sampleGridClamped(grid, nx, ny, ix + 1, iy + m),
      sampleGridClamped(grid, nx, ny, ix + 2, iy + m),
      fx
    );
  }
  return cubicHermite(rowVals[0], rowVals[1], rowVals[2], rowVals[3], fy);
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = (yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInFeature(lon, lat, geom) {
  if (!geom) return false;
  if (geom.type === "Polygon") {
    if (!pointInRing(lon, lat, geom.coordinates[0])) return false;
    for (let h = 1; h < geom.coordinates.length; h++) {
      if (pointInRing(lon, lat, geom.coordinates[h])) return false;
    }
    return true;
  }
  if (geom.type === "MultiPolygon") {
    for (const poly of geom.coordinates) {
      if (pointInRing(lon, lat, poly[0])) {
        let inHole = false;
        for (let h = 1; h < poly.length; h++) {
          if (pointInRing(lon, lat, poly[h])) { inHole = true; break; }
        }
        if (!inHole) return true;
      }
    }
  }
  return false;
}

function hypsometricColor(elevM, isDark) {
  if (elevM <= 0.5) {
    return isDark ? [26, 56, 78] : [132, 180, 206];
  }
  const stops = isDark
    ? [
        [0, 58, 82, 68],
        [40, 74, 96, 72],
        [150, 108, 114, 80],
        [360, 138, 126, 94],
        [620, 168, 156, 130],
        [960, 210, 202, 188],
      ]
    : [
        [0, 176, 198, 150],
        [30, 158, 186, 128],
        [140, 192, 186, 126],
        [340, 212, 182, 132],
        [600, 218, 202, 174],
        [960, 244, 240, 232],
      ];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (elevM >= a[0] && elevM <= b[0]) {
      const t = (elevM - a[0]) / (b[0] - a[0]);
      return [
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
        a[3] + (b[3] - a[3]) * t,
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last[1], last[2], last[3]];
}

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
    };

    this.dragging = false;
    this.lastMouse = { x: 0, y: 0 };
    this._off = document.createElement("canvas");
    this._offCtx = this._off.getContext("2d");

    this._buildSmoothGrid(eventosGeojson);
  }

  _buildSmoothGrid(eventosGeojson) {
    if (!this.raw) return;
    const { nx: rnx, ny: rny, elevations_m: rawElevs, bbox } = this.raw;
    const [lonMin, latMin, lonMax, latMax] = bbox;

    const nx = 160;
    const ny = 120;
    const elevs = new Float32Array(nx * ny);
    const flood = new Uint8Array(nx * ny);

    let adamGeom = null;
    if (eventosGeojson && eventosGeojson.features) {
      const f = eventosGeojson.features.find(
        (ft) => ft.properties && ft.properties.id_episodio === "DANA_ADAM_2026_OCT"
      );
      if (f) adamGeom = f.geometry;
    }

    // Interpolación bicúbica suave del DEM real
    for (let j = 0; j < ny; j++) {
      const v = j / (ny - 1);
      const lat = latMin + v * (latMax - latMin);
      for (let i = 0; i < nx; i++) {
        const u = i / (nx - 1);
        const lon = lonMin + u * (lonMax - lonMin);
        const z = bicubicSample(rawElevs, rnx, rny, u, v);
        elevs[j * nx + i] = z > 0.2 ? z : 0;
        if (adamGeom && pointInFeature(lon, lat, adamGeom)) {
          flood[j * nx + i] = 1;
        }
      }
    }

    // Suavizado ligero para eliminar cualquier escalón residual de cuantización
    const smoothed = new Float32Array(elevs);
    for (let pass = 0; pass < 2; pass++) {
      const src = pass === 0 ? elevs : smoothed;
      const dst = pass === 0 ? smoothed : elevs;
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          const idx = j * nx + i;
          if (src[idx] <= 0.5) {
            dst[idx] = 0;
          } else {
            dst[idx] =
              (src[idx] * 4 + src[idx - 1] + src[idx + 1] + src[idx - nx] + src[idx + nx]) * 0.125;
          }
        }
      }
    }

    this.grid = { nx, ny, elevs, flood, bbox };
  }

  init() {
    if (!this.canvas || !this.ctx || !this.grid) return;
    this._bindEvents();
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(420, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Resolución interna nítida para el rasterizador Z-buffer
    this.rw = Math.min(960, this.width);
    this.rh = Math.round(this.rw * (this.height / this.width));
    this._off.width = this.rw;
    this._off.height = this.rh;
    this._img = this._offCtx.createImageData(this.rw, this.rh);
    this._pix = new Uint32Array(this._img.data.buffer);
    this._zbuf = new Float32Array(this.rw * this.rh);

    this.render();
  }

  setTheme(theme) {
    this.state.theme = theme === "dark" ? "dark" : "light";
    this.render();
  }

  setShowFlood(flag) {
    this.state.showFlood = Boolean(flag);
    this.render();
  }

  setExaggeration(val) {
    this.state.exag = Number(val);
    this.render();
  }

  resetView() {
    this.state.yaw = DEFAULT_VIEW.yaw;
    this.state.pitch = DEFAULT_VIEW.pitch;
    this.state.zoom = DEFAULT_VIEW.zoom;
    this.state.exag = DEFAULT_VIEW.exag;
    this.render();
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

    this.canvas.addEventListener("dblclick", () => this.resetView());

    this.canvas.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); this.state.yaw -= 0.12; this.render(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); this.state.yaw += 0.12; this.render(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); this.state.pitch = Math.min(1.22, this.state.pitch + 0.08); this.render(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); this.state.pitch = Math.max(0.26, this.state.pitch - 0.08); this.render(); }
      else if (e.key === "+" || e.key === "=") { e.preventDefault(); this.state.zoom = Math.min(1.8, this.state.zoom + 0.1); this.render(); }
      else if (e.key === "-") { e.preventDefault(); this.state.zoom = Math.max(0.7, this.state.zoom - 0.1); this.render(); }
      else if (e.key.toLowerCase() === "r") { e.preventDefault(); this.resetView(); }
    });
  }

  _project(nxCoord, nyCoord, zMeters, w, h) {
    // Sistema dextrógiro: +x Este (mar), +y Norte (Oliva), +z Altitud ARRIBA
    const x = nxCoord * 1.24;
    const y = nyCoord * 0.88;
    const z = (zMeters / 950.0) * 0.42 * this.state.exag;

    const cy = Math.cos(this.state.yaw);
    const sy = Math.sin(this.state.yaw);
    const rx = x * cy - y * sy;
    const ry = x * sy + y * cy;

    const cp = Math.cos(this.state.pitch);
    const sp = Math.sin(this.state.pitch);
    const py = ry * sp + z * cp;
    const depth = -ry * cp + z * sp;

    const persp = 3.8 / (3.8 - depth * 0.45);
    const scale = Math.min(w, h) * 0.43 * this.state.zoom * persp;
    return {
      sx: w * 0.5 + rx * scale,
      sy: h * 0.59 - py * scale,
      depth,
    };
  }

  _rasterizeTri(x0, y0, z0, x1, y1, z1, x2, y2, z2, r, g, b) {
    const rw = this.rw;
    const rh = this.rh;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(rw - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(rh - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;

    const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(denom) < 1e-5) return;
    const invD = 1.0 / denom;

    // Color packed ABGR (little-endian Uint32Array para ImageData)
    const packed =
      (255 << 24) |
      ((Math.min(255, Math.max(0, b | 0))) << 16) |
      ((Math.min(255, Math.max(0, g | 0))) << 8) |
      Math.min(255, Math.max(0, r | 0));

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
    if (!ctx || !this.grid || !this._img) return;

    const isDark = this.state.theme === "dark";
    const { nx, ny, elevs, flood, bbox } = this.grid;
    const [lonMin, latMin, lonMax, latMax] = bbox;
    const baseDepthM = -105.0;

    // 1. Fondo estudio limpio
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

    // 2. Limpiar Z-buffer y buffer de píxeles transparente
    this._pix.fill(0);
    this._zbuf.fill(-1e9);

    const rw = this.rw;
    const rh = this.rh;
    const total = nx * ny;
    const sx = new Float32Array(total);
    const sy = new Float32Array(total);
    const sd = new Float32Array(total);

    for (let j = 0; j < ny; j++) {
      const nyc = (j / (ny - 1)) * 2 - 1;
      for (let i = 0; i < nx; i++) {
        const nxc = (i / (nx - 1)) * 2 - 1;
        const idx = j * nx + i;
        const p = this._project(nxc, nyc, elevs[idx], rw, rh);
        sx[idx] = p.sx;
        sy[idx] = p.sy;
        sd[idx] = p.depth;
      }
    }

    // Sombra suave bajo el pedestal diorama
    const c0 = this._project(-1, -1, baseDepthM, this.width, this.height);
    const c1 = this._project(1, -1, baseDepthM, this.width, this.height);
    const c2 = this._project(1, 1, baseDepthM, this.width, this.height);
    const c3 = this._project(-1, 1, baseDepthM, this.width, this.height);
    ctx.save();
    ctx.fillStyle = isDark ? "rgba(0,0,0,0.48)" : "rgba(40,35,28,0.18)";
    ctx.filter = "blur(12px)";
    ctx.beginPath();
    ctx.moveTo(c0.sx, c0.sy + 12);
    ctx.lineTo(c1.sx, c1.sy + 12);
    ctx.lineTo(c2.sx, c2.sy + 12);
    ctx.lineTo(c3.sx, c3.sy + 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Rasterizar superficie de alta resolución con luz solar cálida orientada a la vista girada 180°
    const lx = 0.56, ly = -0.44, lz = 0.70;
    const exagScale = 0.045 * this.state.exag;

    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const i00 = j * nx + i;
        const i10 = i00 + 1;
        const i01 = i00 + nx;
        const i11 = i01 + 1;

        const z00 = elevs[i00], z10 = elevs[i10], z01 = elevs[i01], z11 = elevs[i11];
        const avgZ = (z00 + z10 + z01 + z11) * 0.25;

        const dzdx = (z10 - z00 + z11 - z01) * exagScale;
        const dzdy = (z01 - z00 + z11 - z10) * exagScale;
        let nxv = -dzdx, nyv = -dzdy, nzv = 1.0;
        const len = Math.hypot(nxv, nyv, nzv) || 1.0;
        nxv /= len; nyv /= len; nzv /= len;

        const diff = Math.max(0, nxv * lx + nyv * ly + nzv * lz);
        // Sutil efecto de relieve ambiental: llanuras un pelín más claras, barrancos hondos sombreados
        const shade = avgZ <= 0.5 ? (isDark ? 0.88 : 0.96) : 0.44 + 0.68 * diff;

        let [r, g, b] = hypsometricColor(avgZ, isDark);

        // Curvas de nivel sutiles cada 150 m (realismo cartográfico rayshader)
        if (avgZ > 15 && Math.abs((avgZ % 150) - 75) > 72.5) {
          r *= 0.92; g *= 0.92; b *= 0.92;
        }

        const isFlooded =
          this.state.showFlood &&
          (flood[i00] || flood[i10] || flood[i01] || flood[i11]);
        if (isFlooded) {
          const fr = isDark ? 232 : 196;
          const fg = isDark ? 164 : 108;
          const fb = isDark ? 72 : 20;
          r = r * 0.25 + fr * 0.75;
          g = g * 0.25 + fg * 0.75;
          b = b * 0.25 + fb * 0.75;
        }

        const rr = r * shade, gg = g * shade, bb = b * shade;
        this._rasterizeTri(sx[i00], sy[i00], sd[i00], sx[i10], sy[i10], sd[i10], sx[i11], sy[i11], sd[i11], rr, gg, bb);
        this._rasterizeTri(sx[i00], sy[i00], sd[i00], sx[i11], sy[i11], sd[i11], sx[i01], sy[i01], sd[i01], rr, gg, bb);
      }
    }

    // 4. Paredes laterales sólidas del bloque diorama (corte estratificado)
    const addWall = (iA, iB, nxcA, nycA, nxcB, nycB, rgb) => {
      const bA = this._project(nxcA, nycA, baseDepthM, rw, rh);
      const bB = this._project(nxcB, nycB, baseDepthM, rw, rh);
      this._rasterizeTri(sx[iA], sy[iA], sd[iA], sx[iB], sy[iB], sd[iB], bB.sx, bB.sy, bB.depth, rgb[0], rgb[1], rgb[2]);
      this._rasterizeTri(sx[iA], sy[iA], sd[iA], bB.sx, bB.sy, bB.depth, bA.sx, bA.sy, bA.depth, rgb[0], rgb[1], rgb[2]);
    };

    const wS = isDark ? [48, 44, 40] : [132, 118, 102];
    const wN = isDark ? [34, 31, 28] : [102, 92, 78];
    const wW = isDark ? [60, 55, 48] : [152, 138, 118];
    const wE = isDark ? [38, 46, 56] : [108, 136, 154]; // Corte marítimo en el borde Este

    for (let i = 0; i < nx - 1; i++) {
      const u0 = (i / (nx - 1)) * 2 - 1;
      const u1 = ((i + 1) / (nx - 1)) * 2 - 1;
      addWall(i, i + 1, u0, -1, u1, -1, wS);
      addWall((ny - 1) * nx + i, (ny - 1) * nx + i + 1, u0, 1, u1, 1, wN);
    }
    for (let j = 0; j < ny - 1; j++) {
      const v0 = (j / (ny - 1)) * 2 - 1;
      const v1 = ((j + 1) / (ny - 1)) * 2 - 1;
      addWall(j * nx, (j + 1) * nx, -1, v0, -1, v1, wW);
      addWall(j * nx + (nx - 1), (j + 1) * nx + (nx - 1), 1, v0, 1, v1, wE);
    }

    this._offCtx.putImageData(this._img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this._off, 0, 0, this.width, this.height);

    // 5. Alfileres editoriales nítidos (solo pueblos clave y cumbres principales)
    const landmarks = [
      { name: "Oliva", lon: -0.119, lat: 38.919, elev: 28, peak: false },
      { name: "Pego", lon: -0.118, lat: 38.842, elev: 82, peak: false },
      { name: "Els Poblets", lon: 0.016, lat: 38.849, elev: 12, peak: false },
      { name: "Jávea / Xàbia", lon: 0.163, lat: 38.789, elev: 20, peak: false },
      { name: "Montgó · 753 m", lon: 0.131, lat: 38.807, elev: 753, peak: true },
      { name: "Segària · 508 m", lon: -0.018, lat: 38.831, elev: 508, peak: true },
      { name: "Vall d'Ebo", lon: -0.160, lat: 38.805, elev: 520, peak: true },
    ];

    const stemColor = isDark ? "rgba(239,236,230,0.72)" : "rgba(26,25,23,0.60)";
    const tagBg = isDark ? "rgba(22,26,31,0.90)" : "rgba(255,254,250,0.94)";
    const tagInk = isDark ? "#efece6" : "#1a1917";
    const tagBorder = isDark ? "#58606d" : "#b8b0a1";

    ctx.textAlign = "center";
    for (const lm of landmarks) {
      const nxc = ((lm.lon - lonMin) / (lonMax - lonMin)) * 2 - 1;
      const nyc = ((lm.lat - latMin) / (latMax - latMin)) * 2 - 1;
      const base = this._project(nxc, nyc, lm.elev, this.width, this.height);
      const top = this._project(nxc, nyc, lm.elev + (lm.peak ? 170 : 220), this.width, this.height);

      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy);
      ctx.lineTo(top.sx, top.sy);
      ctx.strokeStyle = stemColor;
      ctx.lineWidth = 1.05;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(base.sx, base.sy, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = lm.peak ? tagInk : (isDark ? "#e3a148" : "#c26d15");
      ctx.fill();

      ctx.font = lm.peak
        ? 'italic 12px "Times New Roman", Times, Georgia, serif'
        : '700 12.5px "Times New Roman", Times, Georgia, serif';
      const w = ctx.measureText(lm.name).width + 12;
      ctx.fillStyle = tagBg;
      ctx.fillRect(top.sx - w / 2, top.sy - 17, w, 19);
      ctx.strokeStyle = tagBorder;
      ctx.lineWidth = 0.7;
      ctx.strokeRect(top.sx - w / 2, top.sy - 17, w, 19);
      ctx.fillStyle = tagInk;
      ctx.fillText(lm.name, top.sx, top.sy - 4);
    }
  }
}
