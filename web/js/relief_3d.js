/**
 * Relieve 3D estilo Rayshader (bloque diorama cortado con sombreado direccional real).
 *
 * - Suaviza bilinealmente el DEM real (64x48 -> 104x78) para un volumen escultórico y limpio.
 * - Calcula normales reales de superficie para hillshading direccional (sol bajo del NO) + luz de cielo.
 * - Dibuja paredes de corte geológico (skirts) alrededor de los 4 bordes y sombra de maqueta.
 * - Proyecta encima la huella real de inundación DANA Adam 2026 (opcional, 1 clic).
 * - Etiquetas mínimas (4 pueblos + 3 picos) para que se entienda al instante.
 */

const PRESETS_3D = {
  anfiteatro: { yaw: -0.28, pitch: 0.62, zoom: 1.02, exag: 2.4, label: "Vista general del anfiteatro" },
  marjal: { yaw: -0.18, pitch: 0.68, zoom: 1.24, exag: 2.8, label: "Marjal Pego–Oliva" },
  girona: { yaw: -0.62, pitch: 0.62, zoom: 1.22, exag: 2.6, label: "Río Girona y Els Poblets" },
  montgo: { yaw: -0.95, pitch: 0.56, zoom: 1.20, exag: 2.3, label: "Montgó y Jávea/Xàbia" },
};

function bilinearSample(grid, nx, ny, u, v) {
  const x = Math.max(0, Math.min(nx - 1.0001, u * (nx - 1)));
  const y = Math.max(0, Math.min(ny - 1.0001, v * (ny - 1)));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const g00 = grid[y0 * nx + x0];
  const g10 = grid[y0 * nx + x0 + 1];
  const g01 = grid[(y0 + 1) * nx + x0];
  const g11 = grid[(y0 + 1) * nx + x0 + 1];
  return (
    g00 * (1 - fx) * (1 - fy) +
    g10 * fx * (1 - fy) +
    g01 * (1 - fx) * fy +
    g11 * fx * fy
  );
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

function hypsometricRGB(elevM, isDark) {
  if (elevM <= 0.6) {
    return isDark ? [24, 52, 74] : [132, 179, 204]; // Mediterráneo limpio
  }
  // Rampa hypsométrica mediterránea clásica estilo rayshader
  const stops = isDark
    ? [
        [0, 56, 78, 66],
        [35, 76, 94, 72],
        [150, 108, 114, 82],
        [360, 134, 122, 92],
        [620, 162, 150, 124],
        [960, 198, 190, 174],
      ]
    : [
        [0, 180, 202, 158],   // Marjal y llano fértil
        [35, 166, 190, 138],  // Vega litoral
        [160, 198, 190, 138], // Piedemonte olivo
        [380, 212, 184, 134], // Laderas ocres
        [640, 218, 200, 174], // Roca caliza (Segària / Montgó)
        [960, 240, 236, 226], // Cumbres soleadas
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
      yaw: PRESETS_3D.anfiteatro.yaw,
      pitch: PRESETS_3D.anfiteatro.pitch,
      zoom: PRESETS_3D.anfiteatro.zoom,
      exag: PRESETS_3D.anfiteatro.exag,
      showFlood: true,
      theme: "light",
    };

    this.dragging = false;
    this.lastMouse = { x: 0, y: 0 };

    // Precomputar malla suavizada (92 x 68) + máscara real de inundación DANA Adam 2026
    this._buildHighResGrid(eventosGeojson);
  }

  _buildHighResGrid(eventosGeojson) {
    if (!this.raw) return;
    const { nx: rnx, ny: rny, elevations_m: rawElevs, bbox } = this.raw;
    const [lonMin, latMin, lonMax, latMax] = bbox;

    const nx = 92;
    const ny = 68;
    const elevs = new Float32Array(nx * ny);
    const flood = new Uint8Array(nx * ny);

    let adamGeom = null;
    if (eventosGeojson && eventosGeojson.features) {
      const f = eventosGeojson.features.find(
        (ft) => ft.properties && ft.properties.id_episodio === "DANA_ADAM_2026_OCT"
      );
      if (f) adamGeom = f.geometry;
    }

    // 1. Muestreo bilineal + rasterizado de huella real
    const temp = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      const v = j / (ny - 1);
      const lat = latMin + v * (latMax - latMin);
      for (let i = 0; i < nx; i++) {
        const u = i / (nx - 1);
        const lon = lonMin + u * (lonMax - lonMin);
        temp[j * nx + i] = Math.max(0, bilinearSample(rawElevs, rnx, rny, u, v));
        if (adamGeom && pointInFeature(lon, lat, adamGeom)) {
          flood[j * nx + i] = 1;
        }
      }
    }

    // 2. Una pasada suave de filtro 3x3 solo en tierra para curvas limpias estilo rayshader
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c = temp[j * nx + i];
        if (c <= 0.6 || i === 0 || j === 0 || i === nx - 1 || j === ny - 1) {
          elevs[j * nx + i] = c;
        } else {
          const avg =
            (c * 4 +
              temp[j * nx + i - 1] +
              temp[j * nx + i + 1] +
              temp[(j - 1) * nx + i] +
              temp[(j + 1) * nx + i]) /
            8;
          elevs[j * nx + i] = avg;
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
    this.applyPreset("anfiteatro");
  }

  applyPreset(key) {
    const p = PRESETS_3D[key] || PRESETS_3D.anfiteatro;
    this.state.yaw = p.yaw;
    this.state.pitch = p.pitch;
    this.state.zoom = p.zoom;
    this.state.exag = p.exag;
    this.render();
    this.onAnnounce(`Relieve centrado: ${p.label}.`);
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

  _project(nxCoord, nyCoord, zMeters) {
    // Sistema dextrógiro: +x Este (mar), +y Norte (Oliva), +z Altitud ARRIBA
    const x = nxCoord * 1.24;
    const y = nyCoord * 0.88;
    const z = (zMeters / 950.0) * 0.42 * this.state.exag;

    const cy = Math.cos(this.state.yaw);
    const sy = Math.sin(this.state.yaw);
    const rx = x * cy - y * sy;
    const ry = x * sy + y * cy;

    // Elevación de cámara: pitch=0 vista horizontal (z arriba), pitch=pi/2 vista cenital (Norte arriba)
    const cp = Math.cos(this.state.pitch);
    const sp = Math.sin(this.state.pitch);
    const py = ry * sp + z * cp;       // Arriba en pantalla: montañas SIEMPRE hacia arriba
    const depth = -ry * cp + z * sp;   // Mayor depth = más cerca de la cámara (se dibuja después)

    const persp = 3.8 / (3.8 - depth * 0.45);
    const scale = Math.min(this.width, this.height) * 0.43 * this.state.zoom * persp;
    return {
      sx: this.width * 0.5 + rx * scale,
      sy: this.height * 0.58 - py * scale,
      depth,
    };
  }

  render() {
    const ctx = this.ctx;
    if (!ctx || !this.grid) return;

    const isDark = this.state.theme === "dark";
    const { nx, ny, elevs, flood, bbox } = this.grid;
    const [lonMin, latMin, lonMax, latMax] = bbox;
    const baseDepthM = -95.0; // Grosor del pedestal diorama

    // Fondo estudio limpio estilo render rayshader
    const bgGrad = ctx.createRadialGradient(
      this.width * 0.5, this.height * 0.44, this.width * 0.08,
      this.width * 0.5, this.height * 0.5, this.width * 0.65
    );
    if (isDark) {
      bgGrad.addColorStop(0, "#232830");
      bgGrad.addColorStop(1, "#121519");
    } else {
      bgGrad.addColorStop(0, "#fbfaf6");
      bgGrad.addColorStop(1, "#e7e2d7");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Preproyectar superficie superior y base del pedestal
    const topPts = new Array(ny);
    const botPts = new Array(ny);
    for (let j = 0; j < ny; j++) {
      topPts[j] = new Array(nx);
      botPts[j] = new Array(nx);
      const nyc = (j / (ny - 1)) * 2 - 1;
      for (let i = 0; i < nx; i++) {
        const nxc = (i / (nx - 1)) * 2 - 1;
        const z = elevs[j * nx + i];
        topPts[j][i] = this._project(nxc, nyc, z);
        if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) {
          botPts[j][i] = this._project(nxc, nyc, baseDepthM);
        }
      }
    }

    // Sombra suave proyectada bajo el bloque diorama (efecto flotante de maqueta)
    const c0 = botPts[0][0];
    const c1 = botPts[0][nx - 1];
    const c2 = botPts[ny - 1][nx - 1];
    const c3 = botPts[ny - 1][0];
    ctx.save();
    ctx.fillStyle = isDark ? "rgba(0,0,0,0.45)" : "rgba(42,38,30,0.18)";
    ctx.filter = "blur(10px)";
    ctx.beginPath();
    ctx.moveTo(c0.sx, c0.sy + 10);
    ctx.lineTo(c1.sx, c1.sy + 10);
    ctx.lineTo(c2.sx, c2.sy + 10);
    ctx.lineTo(c3.sx, c3.sy + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Dirección de la luz solar (sol dorado desde el NO / izquierda-arriba)
    const lx = -0.64, ly = 0.42, lz = 0.64;
    const faces = [];

    // 1. Caras del terreno con sombreado Lambert real + color hipsométrico + agua DANA Adam
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const z00 = elevs[j * nx + i];
        const z10 = elevs[j * nx + i + 1];
        const z11 = elevs[(j + 1) * nx + i + 1];
        const z01 = elevs[(j + 1) * nx + i];
        const avgZ = (z00 + z10 + z11 + z01) * 0.25;

        // Normales reales (+z arriba) a partir del gradiente del DEM
        const dzdx = ((z10 - z00) + (z11 - z01)) * 0.036 * this.state.exag;
        const dzdy = ((z01 - z00) + (z11 - z10)) * 0.036 * this.state.exag;
        let nxv = -dzdx, nyv = -dzdy, nzv = 1.0;
        const len = Math.hypot(nxv, nyv, nzv) || 1.0;
        nxv /= len; nyv /= len; nzv /= len;

        const diff = Math.max(0, nxv * lx + nyv * ly + nzv * lz);
        const shade = avgZ <= 0.6 ? 0.94 + 0.06 * nzv : 0.42 + 0.70 * diff;

        let [r, g, b] = hypsometricRGB(avgZ, isDark);

        // Si la huella oficial DANA Adam cubre la celda, teñir de agua/ámbar translúcido
        const isFlooded =
          this.state.showFlood &&
          (flood[j * nx + i] || flood[j * nx + i + 1] || flood[(j + 1) * nx + i] || flood[(j + 1) * nx + i + 1]);
        if (isFlooded) {
          const fr = isDark ? 227 : 194;
          const fg = isDark ? 161 : 109;
          const fb = isDark ? 72 : 21;
          r = r * 0.28 + fr * 0.72;
          g = g * 0.28 + fg * 0.72;
          b = b * 0.28 + fb * 0.72;
        }

        const p00 = topPts[j][i], p10 = topPts[j][i + 1], p11 = topPts[j + 1][i + 1], p01 = topPts[j + 1][i];
        faces.push({
          depth: (p00.depth + p10.depth + p11.depth + p01.depth) * 0.25,
          pts: [p00, p10, p11, p01],
          fill: `rgb(${Math.min(255, Math.round(r * shade))},${Math.min(255, Math.round(g * shade))},${Math.min(255, Math.round(b * shade))})`,
        });
      }
    }

    // 2. Paredes laterales del bloque diorama (skirts de corte rayshader)
    const addSkirt = (t0, t1, b1, b0, color) => {
      faces.push({
        depth: (t0.depth + t1.depth + b1.depth + b0.depth) * 0.25,
        pts: [t0, t1, b1, b0],
        fill: color,
      });
    };

    const skirtSouth = isDark ? "#2a2723" : "#7e7262";
    const skirtNorth = isDark ? "#1e1c1a" : "#665c4e";
    const skirtWest = isDark ? "#332f29" : "#938571";
    const skirtEast = isDark ? "#24221f" : "#6e6355";

    for (let i = 0; i < nx - 1; i++) {
      addSkirt(topPts[0][i], topPts[0][i + 1], botPts[0][i + 1], botPts[0][i], skirtSouth);
      addSkirt(topPts[ny - 1][i], topPts[ny - 1][i + 1], botPts[ny - 1][i + 1], botPts[ny - 1][i], skirtNorth);
    }
    for (let j = 0; j < ny - 1; j++) {
      addSkirt(topPts[j][0], topPts[j + 1][0], botPts[j + 1][0], botPts[j][0], skirtWest);
      addSkirt(topPts[j][nx - 1], topPts[j + 1][nx - 1], botPts[j + 1][nx - 1], botPts[j][nx - 1], skirtEast);
    }

    // Ordenar pintor de atrás hacia delante y pintar sin rejilla ruidosa (efecto sólido rayshader!)
    faces.sort((a, b) => a.depth - b.depth);
    for (const f of faces) {
      ctx.beginPath();
      ctx.moveTo(f.pts[0].sx, f.pts[0].sy);
      ctx.lineTo(f.pts[1].sx, f.pts[1].sy);
      ctx.lineTo(f.pts[2].sx, f.pts[2].sy);
      ctx.lineTo(f.pts[3].sx, f.pts[3].sy);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.strokeStyle = f.fill;
      ctx.lineWidth = 0.65;
      ctx.stroke();
    }

    // 3. Etiquetas limpias con alfiler vertical fino (solo hitos esenciales)
    const landmarks = [
      { name: "Oliva", lon: -0.119, lat: 38.919, elev: 28, peak: false },
      { name: "Pego", lon: -0.118, lat: 38.842, elev: 82, peak: false },
      { name: "Els Poblets", lon: 0.016, lat: 38.849, elev: 12, peak: false },
      { name: "Jávea / Xàbia", lon: 0.163, lat: 38.789, elev: 20, peak: false },
      { name: "Montgó · 753 m", lon: 0.131, lat: 38.807, elev: 753, peak: true },
      { name: "Segària · 508 m", lon: -0.018, lat: 38.831, elev: 508, peak: true },
      { name: "Vall d'Ebo", lon: -0.160, lat: 38.805, elev: 520, peak: true },
    ];

    const stemColor = isDark ? "rgba(239,236,230,0.65)" : "rgba(26,25,23,0.55)";
    const tagBg = isDark ? "rgba(22,26,31,0.88)" : "rgba(255,254,250,0.92)";
    const tagInk = isDark ? "#efece6" : "#1a1917";
    const tagBorder = isDark ? "#4e5561" : "#b8b0a1";

    ctx.textAlign = "center";
    for (const lm of landmarks) {
      const nxc = ((lm.lon - lonMin) / (lonMax - lonMin)) * 2 - 1;
      const nyc = ((lm.lat - latMin) / (latMax - latMin)) * 2 - 1;
      const base = this._project(nxc, nyc, lm.elev);
      const top = this._project(nxc, nyc, lm.elev + (lm.peak ? 160 : 220));

      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy);
      ctx.lineTo(top.sx, top.sy);
      ctx.strokeStyle = stemColor;
      ctx.lineWidth = 1.0;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(base.sx, base.sy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = lm.peak ? (isDark ? "#efece6" : "#1a1917") : (isDark ? "#e3a148" : "#c26d15");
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
