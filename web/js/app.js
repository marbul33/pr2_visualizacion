/**
 * Orquestador principal de la vista editorial, modo Vista libre y componentes sincronizados.
 */

import { DATA_PATHS, FREE_VIEW_CAMERA, HOME_CAMERA, STORY_CHAPTERS } from "./config.js";
import { CartographicMapEngine } from "./map_engine.js";
import { Relief3DEngine } from "./relief_3d.js";
import { ScrollytellingController } from "./scrollytelling.js";

const fmtInt = (n) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 }).format(Number(n || 0));
const fmtDec = (n, d = 1) => new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(n || 0));
const escHtml = (val) =>
  String(val ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function buildPopupHtml(props, kind) {
  if (kind === "station") {
    const isGauge = props.tipo_punto === "PLUVIOMETRO_VERIFICADO";
    const rows = isGauge
      ? `
        <tr><td>Episodio</td><td class="num">${escHtml(props.fecha_pico)}</td></tr>
        <tr><td>Acumulado 24 h</td><td class="num">${fmtDec(props.precip_24h_mm, 1)} mm</td></tr>
        <tr><td>Intensidad 1 h</td><td class="num">${fmtDec(props.intensidad_1h_mm, 1)} mm/h</td></tr>`
      : `
        <tr><td>Episodio</td><td class="num">${escHtml(props.fecha_pico)}</td></tr>
        <tr><td>Calado observado</td><td class="num">${fmtDec(props.calado_m, 2)} m</td></tr>`;
    return `
      <div class="popup-card">
        <p class="popup-eyebrow">${isGauge ? "Pluviómetro" : "Calado SGRT"} · ${escHtml(props.red)}</p>
        <h4 class="popup-title">${escHtml(props.nombre)}</h4>
        <table class="popup-table"><tbody>${rows}</tbody></table>
        <p class="popup-foot">Registro verificado (${escHtml(props.origen_dato)}).</p>
      </div>`;
  }

  const isSection = kind === "section";
  const imputed = props.imputado_flag === true || props.imputado_flag === "true";
  const title = isSection ? `${escHtml(props.municipio)} · ${escHtml(props.id_unidad)}` : escHtml(props.municipio);
  const eyebrow = isSection ? `Sección censal · ${escHtml(props.comarca)}` : `Municipio · ${escHtml(props.comarca)}`;
  return `
    <div class="popup-card">
      <p class="popup-eyebrow">${eyebrow}</p>
      <h4 class="popup-title">${title}</h4>
      <table class="popup-table">
        <tbody>
          <tr><td>Población (padrón)</td><td class="num">${fmtInt(props.pob_total_hab)} hab.</td></tr>
          <tr><td>Renta media hogar</td><td class="num">${fmtInt(props.renta_media_hogar_eur)} €</td></tr>
          <tr><td>≥ 65 años / Hogares 1 pers.</td><td class="num">${fmtDec(props.pct_pob_65_mas, 1)} % / ${fmtDec(props.pct_hogares_unipersonales, 1)} %</td></tr>
          <tr><td>Suelo en PATRICOVA</td><td class="num">${fmtDec(props.pct_cobertura_patricova, 1)} %</td></tr>
          <tr><td>Inundado DANA 2024</td><td class="num">${fmtDec(props.sup_dana_2024_ha, 1)} ha</td></tr>
          <tr><td>Inundado Adam 2026</td><td class="num">${fmtDec(props.sup_dana_adam_2026_ha, 1)} ha</td></tr>
          <tr><td>Inundado fuera PATRICOVA</td><td class="num">${fmtDec(props.tasa_discordancia_cartografica_pct, 1)} %</td></tr>
          <tr><td>IVSI (vulnerab. 0–100)</td><td class="num"><strong>${fmtDec(props.indice_ivsi, 1)}</strong></td></tr>
        </tbody>
      </table>
      <p class="popup-foot">${imputed ? `Imputado (${escHtml(props.metodo_imputacion)}).` : "Datos oficiales INE / ICV (sin imputación)."}</p>
    </div>`;
}

function announce(msg) {
  const el = document.getElementById("a11y-announcer");
  if (el) el.textContent = msg;
}

function getFeatureCenter(feature) {
  const geom = feature.geometry;
  let pts = [];
  if (geom.type === "Point") return geom.coordinates;
  if (geom.type === "Polygon") pts = geom.coordinates[0];
  else if (geom.type === "MultiPolygon") pts = geom.coordinates[0][0];
  if (!pts.length) return [-0.05, 38.86];
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sx += p[0];
    sy += p[1];
  }
  return [sx / pts.length, sy / pts.length];
}

async function fetchJson(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} cargando ${url}`);
  return resp.json();
}

function renderProvenance(manifest, findings) {
  const el = document.getElementById("data-provenance");
  if (!el) return;
  const isOfficial = manifest.pipeline_mode === "real" && manifest.video_closure_ready === true;
  el.textContent = isOfficial
    ? `DATOS OFICIALES CONSOLIDADOS · ICV, GVA, INE ADRH y DEM (${findings.summary_kpis.municipios_cv_analizados} municipios · ${findings.summary_kpis.secciones_eje_analizadas} secciones censales)`
    : "Modo de validación sintética (MOCK).";
}

let lastLegendKey = "";
function renderLegend(layers) {
  const box = document.getElementById("map-legend");
  if (!box) return;
  const items = [];
  if (layers.dana2024) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--dana-2024);"></span>Huella DANA 2024</div>`);
  if (layers.danaAdam2026) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--dana-adam);"></span>Huella DANA Adam 2026</div>`);
  if (layers.discordancia) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--discordance);"></span>Fuera de PATRICOVA</div>`);
  if (layers.patricova) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--patricova);"></span>PATRICOVA oficial (ámbitos foco)</div>`);
  if (layers.estaciones) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--dana-adam);border-radius:50%;"></span>Estaciones y calados</div>`);
  if (layers.municipios) items.push(`<div class="legend-item"><span class="swatch swatch-outline"></span>Límites municipales</div>`);
  const nextHtml = items.length ? items.join("") : `<div class="legend-item">Sin capas superpuestas</div>`;
  const nextKey = items.length ? Object.entries(layers).map(([k, v]) => `${k}:${v}`).join("|") : "empty";
  if (nextKey === lastLegendKey) return;
  lastLegendKey = nextKey;

  if (!box.innerHTML) {
    box.innerHTML = `<div class="legend-inner">${nextHtml}</div>`;
    return;
  }
  box.classList.add("is-swapping");
  clearTimeout(renderLegend._t);
  renderLegend._t = setTimeout(() => {
    box.innerHTML = `<div class="legend-inner">${nextHtml}</div>`;
    box.classList.remove("is-swapping");
  }, 150);
}

function buildCalloutHtml(chapterId, municipios, secciones, findings) {
  const muns = municipios.features.map((f) => f.properties);
  const secs = secciones.features.map((f) => f.properties);

  if (chapterId === "cap-1") {
    const top = [...muns]
      .sort((a, b) => b.sup_huella_acum_2022_2026_ha - a.sup_huella_acum_2022_2026_ha)
      .slice(0, 6);
    return {
      tone: "callout-tone-navy",
      html: `
        <p class="callout-eyebrow">Resumen 2024–2026 · Top 6 municipios</p>
        <h3 class="callout-title">Mayor superficie inundada acumulada</h3>
        <table class="callout-table">
          <thead><tr><th>#</th><th>Municipio</th><th class="num">Inundado</th></tr></thead>
          <tbody>
            ${top.map((r, i) => `
              <tr>
                <td class="callout-rank">${i + 1}</td>
                <td><strong>${r.municipio}</strong><span class="callout-sub">${r.comarca} · Inundado fuera PATRICOVA: ${fmtDec(r.tasa_discordancia_cartografica_pct, 1)} %</span></td>
                <td class="callout-val">${fmtInt(r.sup_huella_acum_2022_2026_ha)} ha</td>
              </tr>`).join("")}
          </tbody>
        </table>
        <div class="callout-foot">Huellas oficiales ICV (2024 + Adam 2026) calculadas en EPSG:25830.</div>`,
    };
  }

  if (chapterId === "cap-2") {
    const top = [...muns]
      .filter((r) => r.sup_dana_2024_ha > 0)
      .sort((a, b) => b.sup_dana_2024_ha - a.sup_dana_2024_ha)
      .slice(0, 8);
    return {
      tone: "callout-tone-blue",
      html: `
        <p class="callout-eyebrow">DANA 29 oct. 2024 · Top 8 municipios</p>
        <h3 class="callout-title">Superficie inundada y desborde</h3>
        <table class="callout-table">
          <thead><tr><th>#</th><th>Municipio</th><th class="num">Inundado</th></tr></thead>
          <tbody>
            ${top.map((r, i) => `
              <tr>
                <td class="callout-rank">${i + 1}</td>
                <td><strong>${r.municipio}</strong><span class="callout-sub">Renta hogar ${fmtInt(r.renta_media_hogar_eur)} € · Fuera PATRICOVA: ${fmtDec(r.tasa_discordancia_cartografica_pct, 1)} %</span></td>
                <td class="callout-val">${fmtInt(r.sup_dana_2024_ha)} ha</td>
              </tr>`).join("")}
          </tbody>
        </table>
        <div class="callout-foot">Global episodio: 42.550 ha inundadas (16,5 % fuera de PATRICOVA).</div>`,
    };
  }

  if (chapterId === "cap-3") {
    const top = [...muns]
      .filter((r) => r.sup_dana_adam_2026_ha > 0.5)
      .sort((a, b) => b.sup_dana_adam_2026_ha - a.sup_dana_adam_2026_ha)
      .slice(0, 8);
    return {
      tone: "callout-tone-amber",
      html: `
        <p class="callout-eyebrow">DANA Adam oct. 2026 · Top 8 municipios</p>
        <h3 class="callout-title">Superficie inundada en La Safor y Marina Alta</h3>
        <table class="callout-table">
          <thead><tr><th>#</th><th>Municipio</th><th class="num">Inundado</th></tr></thead>
          <tbody>
            ${top.map((r, i) => `
              <tr>
                <td class="callout-rank">${i + 1}</td>
                <td><strong>${r.municipio}</strong><span class="callout-sub">Suelo en PATRICOVA: ${fmtDec(r.pct_cobertura_patricova, 0)} % · Inundado fuera: ${fmtDec(r.tasa_discordancia_cartografica_pct, 1)} %</span></td>
                <td class="callout-val">${fmtDec(r.sup_dana_adam_2026_ha, 1)} ha</td>
              </tr>`).join("")}
          </tbody>
        </table>
        <div class="callout-foot">Fuente: ICV WFS 2702_DANAAdam2026 (1.022,8 ha inundadas).</div>`,
    };
  }

  if (chapterId === "cap-4") {
    const p2 = (findings.questions || []).find((q) => q.id === "P2");
    const rows = p2 && p2.breakdown ? p2.breakdown : [];
    return {
      tone: "callout-tone-plum",
      html: `
        <p class="callout-eyebrow">Eje focal · Renta vs. suelo inundable</p>
        <h3 class="callout-title">Renta por hogar y riesgo oficial (INE 2024)</h3>
        <table class="callout-table">
          <thead><tr><th>Municipio</th><th class="num">Renta hogar</th></tr></thead>
          <tbody>
            ${rows.map((r) => {
              const rangeLabel = r.n_secciones > 1
                ? `Secciones: ${fmtInt(r.renta_min_eur)}–${fmtInt(r.renta_max_eur)} €`
                : `1 sección censal`;
              return `
              <tr>
                <td><strong>${r.municipio}</strong><span class="callout-sub">${rangeLabel} · Suelo en PATRICOVA: ${fmtDec(r.pct_patricova_medio, 0)} %</span></td>
                <td class="callout-val">${fmtInt(r.renta_media_eur)} €</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
        <div class="callout-foot">Renta neta media oficial INE y % de superficie municipal en PATRICOVA.</div>`,
    };
  }

  if (chapterId === "cap-5") {
    const top = [...secs]
      .filter((r) => r.eje_focal === true)
      .sort((a, b) => b.indice_ivsi - a.indice_ivsi)
      .slice(0, 6);
    return {
      tone: "callout-tone-green",
      html: `
        <p class="callout-eyebrow">Top 6 secciones censales más vulnerables</p>
        <h3 class="callout-title">Índice de vulnerabilidad IVSI (0–100)</h3>
        <table class="callout-table">
          <thead><tr><th>#</th><th>Sección</th><th class="num">IVSI</th></tr></thead>
          <tbody>
            ${top.map((r, i) => `
              <tr>
                <td class="callout-rank">${i + 1}</td>
                <td><strong>${r.municipio}</strong> · ${r.id_unidad}<span class="callout-sub">≥65 años: ${fmtDec(r.pct_pob_65_mas, 1)} % · Hogares 1 pers.: ${fmtDec(r.pct_hogares_unipersonales, 1)} % · ${fmtInt(r.renta_media_hogar_eur)} €</span></td>
                <td class="callout-val">${fmtDec(r.indice_ivsi, 1)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
        <div class="callout-foot">IVSI es una estimación (0–100) sobre datos oficiales INE e ICV.</div>`,
    };
  }

  const p4 = (findings.questions || []).find((q) => q.id === "P4");
  const rows = p4 && p4.breakdown ? p4.breakdown : [];
  return {
    tone: "callout-tone-slate",
    html: `
      <p class="callout-eyebrow">Estacionalidad otoñal · Estimación</p>
      <h3 class="callout-title">Población expuesta: padrón vs. otoño</h3>
      <table class="callout-table">
        <thead><tr><th>Municipio</th><th class="num">Exp. otoño</th></tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td><strong>${r.municipio}</strong><span class="callout-sub">Expuestos padrón: ${fmtInt(r.pob_expuesta_padron_hab)} (de ${fmtInt(r.pob_padron_hab)} hab.) · ×${fmtDec(r.multiplicador_otono, 2)}</span></td>
              <td class="callout-val">${fmtInt(r.pob_expuesta_otono_hab)}</td>
            </tr>`).join("")}
        </tbody>
      </table>
      <div class="callout-foot">Población estimada en zona inundable (4 municipios): 21.050 → 32.712 (+55,4 %).</div>`,
  };
}

function renderKeyFindings(findings) {
  const grid = document.getElementById("findings-grid");
  if (!grid || !findings.questions) return;
  grid.innerHTML = findings.questions
    .map(
      (q) => `
      <article class="finding-item">
        <div class="finding-meta">${q.id} · ${q.nature}</div>
        <h3>${q.title}</h3>
        <p>${q.verdict}</p>
        <div class="finding-limit">Limitación: ${q.limitation}</div>
      </article>`
    )
    .join("");
}

function renderAccessibleTable(seccionesGeojson, filterText = "", onlyFocal = true) {
  const tbody = document.getElementById("accessible-table-body");
  const summaryEl = document.getElementById("table-count-summary");
  if (!tbody) return;

  const q = filterText.trim().toLowerCase();
  const rows = seccionesGeojson.features
    .map((f) => f.properties)
    .filter((p) => !onlyFocal || p.eje_focal === true)
    .filter((p) => !q || `${p.municipio} ${p.id_unidad} ${p.comarca}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.indice_ivsi) - Number(a.indice_ivsi));

  if (summaryEl) summaryEl.textContent = `${rows.length} secciones censales`;

  tbody.innerHTML = rows
    .map(
      (p) => `
      <tr>
        <td>${p.id_unidad}</td>
        <td><strong>${p.municipio}</strong></td>
        <td>${p.eje_focal ? "Eje focal" : "Corredor"}</td>
        <td class="num">${fmtInt(p.pob_total_hab)}</td>
        <td class="num">${fmtInt(p.renta_media_hogar_eur)} €</td>
        <td class="num">${fmtDec(p.pct_pob_65_mas, 1)} %</td>
        <td class="num">${fmtDec(p.pct_hogares_unipersonales, 1)} %</td>
        <td class="num">${fmtDec(p.sup_dana_adam_2026_ha, 2)} ha</td>
        <td class="num">${fmtDec(p.tasa_discordancia_cartografica_pct, 1)} %</td>
        <td class="num"><strong>${fmtDec(p.indice_ivsi, 1)}</strong></td>
        <td>${p.imputado_flag ? `Sí (${p.metodo_imputacion})` : "No"}</td>
      </tr>`
    )
    .join("");
}

function buildGazetteer(municipios) {
  const items = [
    { label: "Oliva · Marjal de Pego-Oliva", center: [-0.115, 38.914], zoom: 12.1, scale: "secciones" },
    { label: "Pego · Corral de Rata", center: [-0.118, 38.842], zoom: 12.3, scale: "secciones" },
    { label: "Els Poblets · Río Girona", center: [0.016, 38.849], zoom: 12.8, scale: "secciones" },
    { label: "Jávea/Xàbia · Río Gorgos y El Arenal", center: [0.163, 38.789], zoom: 12.1, scale: "secciones" },
    { label: "L'Horta Sud · Rambla del Poyo (2024)", center: [-0.418, 39.428], zoom: 11.2, scale: "municipios" },
  ];
  municipios.features.forEach((f) => {
    items.push({
      label: `${f.properties.municipio} (${f.properties.comarca})`,
      center: getFeatureCenter(f),
      zoom: f.properties.eje_focal ? 12.0 : 10.6,
      scale: f.properties.eje_focal ? "secciones" : "municipios",
      props: f.properties,
    });
  });
  return items;
}

  // Evita restauración de scroll/estado al recargar (F5).
if ("scrollRestoration" in history) {
  history.scrollRestoration = "manual";
}
window.addEventListener("beforeunload", () => {
  window.scrollTo(0, 0);
});

async function bootstrap() {
  window.scrollTo(0, 0);
  const [manifest, findings, municipios, secciones, patricova, eventos, estaciones, relieve3d] = await Promise.all([
    fetchJson(DATA_PATHS.manifest),
    fetchJson(DATA_PATHS.findings),
    fetchJson(DATA_PATHS.municipios),
    fetchJson(DATA_PATHS.secciones),
    fetchJson(DATA_PATHS.patricova),
    fetchJson(DATA_PATHS.eventos),
    fetchJson(DATA_PATHS.estaciones),
    fetchJson(DATA_PATHS.relieve3d),
  ]);
  const cvBorder = await fetch(DATA_PATHS.cvBorder)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

  renderProvenance(manifest, findings);
  renderKeyFindings(findings);
  renderAccessibleTable(secciones, "", true);

  const mapEngine = new CartographicMapEngine(
    "map-canvas",
    { municipios, secciones, patricova, eventos, estaciones, cvBorder },
    {
      onSelectFeature: (props, kind, lngLat) => {
        mapEngine.showPopup(lngLat, buildPopupHtml(props, kind));
      },
    }
  );
  await mapEngine.init();

  const relief3D = new Relief3DEngine("relief-3d-canvas", relieve3d, eventos, { onAnnounce: announce });
  relief3D.init();

  const syncControls = () => {
    document.getElementById("chk-patricova").checked = mapEngine.state.layers.patricova;
    document.getElementById("chk-dana2024").checked = mapEngine.state.layers.dana2024;
    document.getElementById("chk-adam2026").checked = mapEngine.state.layers.danaAdam2026;
    document.getElementById("chk-discordancia").checked = mapEngine.state.layers.discordancia;
    document.getElementById("chk-estaciones").checked = mapEngine.state.layers.estaciones;
    document.getElementById("chk-municipios").checked = mapEngine.state.layers.municipios;
    renderLegend(mapEngine.state.layers);
  };

  const scrolly = new ScrollytellingController({
    onActivateChapter: (chapter) => {
      if (mapEngine.state.freeView) return;
      mapEngine.applyChapterState(chapter);
      syncControls();
      announce(`${chapter.num}: ${chapter.title}`);
    },
  });
  scrolly.mount("story-steps", "chapter-dots", (chapterId) =>
    buildCalloutHtml(chapterId, municipios, secciones, findings)
  );
  mapEngine.applyChapterState(STORY_CHAPTERS[0]);
  syncControls();

  const coverScreen = document.getElementById("cover-screen");
  const topbar = document.getElementById("topbar");
  const btnStartStory = document.getElementById("btn-start-story");
  if (btnStartStory) {
    btnStartStory.addEventListener("click", () => {
      storyBand.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  const storyBand = document.getElementById("story-band");
  const legendEl = document.getElementById("map-legend");
  const dotsEl = document.getElementById("chapter-dots");
  const floatingActions = document.getElementById("floating-map-actions");
  let lastPastCover = null;
  let lastInStory = null;
  let scrollRaf = false;

  const toggleOverlayChrome = () => {
    if (mapEngine.state.freeView) {
      if (lastPastCover !== true) {
        topbar.classList.remove("is-hidden");
        lastPastCover = true;
      }
      if (lastInStory !== true) {
        legendEl.classList.remove("is-hidden");
        floatingActions.classList.remove("is-hidden");
        lastInStory = true;
      }
      return;
    }
    const coverBottom = coverScreen ? coverScreen.getBoundingClientRect().bottom : 0;
    const pastCover = coverBottom <= 140;
    const rect = storyBand.getBoundingClientRect();
    // Se oculta antes de que asome la sección de la maqueta 3D.
    const inStory = pastCover && rect.bottom > window.innerHeight * 0.88;

    if (pastCover !== lastPastCover) {
      topbar.classList.toggle("is-hidden", !pastCover);
      lastPastCover = pastCover;
    }
    if (inStory !== lastInStory) {
      legendEl.classList.toggle("is-hidden", !inStory);
      floatingActions.classList.toggle("is-hidden", !inStory);
      if (dotsEl) dotsEl.classList.toggle("is-hidden", !inStory);
      lastInStory = inStory;
    }
  };
  window.addEventListener(
    "scroll",
    () => {
      if (scrollRaf) return;
      scrollRaf = true;
      requestAnimationFrame(() => {
        scrollRaf = false;
        toggleOverlayChrome();
      });
    },
    { passive: true }
  );
  toggleOverlayChrome();

  // Drawer "Capas"
  const drawer = document.getElementById("layers-drawer");
  const btnLayers = document.getElementById("btn-layers");
  const closeDrawerBtn = document.getElementById("btn-close-drawer");
  const setDrawerOpen = (open) => {
    drawer.hidden = !open;
    btnLayers.setAttribute("aria-expanded", String(open));
    btnLayers.classList.toggle("is-active", open);
  };
  btnLayers.addEventListener("click", () => setDrawerOpen(drawer.hidden));
  closeDrawerBtn.addEventListener("click", () => setDrawerOpen(false));

  let activeTemporalMode = null;
  const resetFilterInputs = () => {
    activeTemporalMode = null;
    document.getElementById("chk-palette-cb").checked = false;
    document.body.classList.remove("palette-cb");
    mapEngine.setPalette("editorial");
    document.getElementById("gazetteer-input").value = "";
    document.getElementById("gazetteer-results").classList.remove("open");
    document.querySelectorAll("[data-temporal]").forEach((b) => b.setAttribute("aria-pressed", "false"));
  };

  const btnModeStory = document.getElementById("btn-mode-story");
  const btnModeFree = document.getElementById("btn-mode-free");
  const btnToggleTexts = document.getElementById("btn-toggle-texts");
  const btnClearFilters = document.getElementById("btn-clear-filters");

  const setTextsHidden = (hidden) => {
    document.body.classList.toggle("hide-story-texts", hidden);
    btnToggleTexts.textContent = hidden ? "Mostrar textos" : "Ocultar textos";
    btnToggleTexts.setAttribute("aria-pressed", String(hidden));
  };
  btnToggleTexts.addEventListener("click", () => {
    setTextsHidden(!document.body.classList.contains("hide-story-texts"));
  });

  document.getElementById("btn-restart-story").addEventListener("click", () => {
    setTextsHidden(false);
    scrolly.suspendFor(450);
    scrolly.activeIndex = 0;
    scrolly.stepElements.forEach((el, i) => el.classList.toggle("is-active", i === 0));
    scrolly.dotElements.forEach((el, i) => el.classList.toggle("is-active", i === 0));
    mapEngine.setScale(STORY_CHAPTERS[0].scale);
    mapEngine.setLayerVisibility({ ...STORY_CHAPTERS[0].layers, municipios: false });
    mapEngine.resetView(HOME_CAMERA, true);
    syncControls();
    storyBand.scrollIntoView({ behavior: "instant", block: "start" });
    announce("Relato reiniciado al capítulo I.");
  });

  const setFreeView = (enable, resetToStoryStart = true) => {
    scrolly.suspendFor(500);
    setTextsHidden(false);
    document.body.classList.toggle("free-view", enable);
    mapEngine.setFreeView(enable);
    btnModeStory.classList.toggle("is-active", !enable);
    btnModeStory.setAttribute("aria-selected", String(!enable));
    btnModeFree.classList.toggle("is-active", enable);
    btnModeFree.setAttribute("aria-selected", String(enable));
    btnClearFilters.hidden = !enable;
    setDrawerOpen(enable);

    if (enable) {
      mapEngine.clearAllLayers();
      resetFilterInputs();
      if (mapEngine.map) mapEngine.map.resize();
      mapEngine.resetView(FREE_VIEW_CAMERA, true);
      syncControls();
      announce("Vista libre activada. Todas las capas deseleccionadas y panel de capas desplegado.");
    } else {
      resetFilterInputs();
      mapEngine.setLayerVisibility({ municipios: false });
      if (mapEngine.map) mapEngine.map.resize();
      if (resetToStoryStart) {
        // behavior: "instant" evita que <html scroll-behavior: smooth> muestre la portada medio segundo antes de bajar.
        storyBand.scrollIntoView({ behavior: "instant", block: "start" });
        scrolly.activeIndex = 0;
        scrolly.stepElements.forEach((el, i) => el.classList.toggle("is-active", i === 0));
        scrolly.dotElements.forEach((el, i) => el.classList.toggle("is-active", i === 0));
        mapEngine.setScale(STORY_CHAPTERS[0].scale);
        mapEngine.setLayerVisibility({ ...STORY_CHAPTERS[0].layers, municipios: false });
        mapEngine.resetView(HOME_CAMERA, true);
      }
      syncControls();
      toggleOverlayChrome();
      announce("Relato reiniciado al capítulo I.");
    }
  };
  btnModeStory.addEventListener("click", () => {
    if (mapEngine.state.freeView) setFreeView(false);
  });
  btnModeFree.addEventListener("click", () => {
    if (!mapEngine.state.freeView) setFreeView(true);
  });

  // Saltos directos desde la barra superior: instantáneos sin disparar capítulos intermedios.
  const triggerArrive = (el) => {
    el.classList.remove("section-arrive");
    void el.offsetWidth;
    el.classList.add("section-arrive");
  };

  document.querySelectorAll('.topbar a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (e) => {
      const targetId = link.getAttribute("href");
      const targetEl = targetId ? document.querySelector(targetId) : null;
      if (!targetEl) return;
      e.preventDefault();
      scrolly.suspendFor(600);
      if (mapEngine.state.freeView) {
        setFreeView(false, false);
      }
      requestAnimationFrame(() => {
        if (targetId === "#story-band") {
          scrolly.activate(0, false);
          mapEngine.resetView(HOME_CAMERA);
          syncControls();
          targetEl.scrollIntoView({ behavior: "instant", block: "start" });
        } else {
          targetEl.scrollIntoView({ behavior: "instant", block: "start" });
          triggerArrive(targetEl);
        }
        toggleOverlayChrome();
      });
    });
  });

  btnClearFilters.addEventListener("click", () => {
    mapEngine.clearAllLayers();
    resetFilterInputs();
    syncControls();
    announce("Filtros limpiados. Mapa base desnudo.");
  });

  document.getElementById("btn-reset-view").addEventListener("click", () => {
    mapEngine.resetView(HOME_CAMERA);
    announce("Vista del mapa centrada a la posición original.");
  });

  const btnTheme = document.getElementById("btn-theme");
  btnTheme.addEventListener("click", () => {
    const isDark = document.body.classList.toggle("theme-dark");
    const themeKey = isDark ? "dark" : "light";
    btnTheme.setAttribute("aria-checked", String(isDark));
    mapEngine.setTheme(themeKey);
    relief3D.setTheme(themeKey);
    announce(isDark ? "Modo oscuro activado." : "Modo claro activado.");
  });

  // Paleta segura para daltonismo (mapa 2D)
  document.getElementById("chk-palette-cb").addEventListener("change", (e) => {
    const on = e.target.checked;
    const palette = on ? "colorblind" : "editorial";
    document.body.classList.toggle("palette-cb", on);
    mapEngine.setPalette(palette);
  });

  const layerMap = {
    patricova: "chk-patricova",
    dana2024: "chk-dana2024",
    danaAdam2026: "chk-adam2026",
    discordancia: "chk-discordancia",
    estaciones: "chk-estaciones",
    municipios: "chk-municipios",
  };
  Object.entries(layerMap).forEach(([key, id]) => {
    document.getElementById(id).addEventListener("change", (e) => {
      mapEngine.setLayerVisibility({ [key]: e.target.checked });
      if (!e.target.checked && activeTemporalMode) {
        const tempBtn = document.querySelector(`[data-temporal="${activeTemporalMode}"]`);
        if (key === "dana2024" || key === "danaAdam2026" || key === "discordancia" || key === "patricova") {
          activeTemporalMode = null;
          if (tempBtn) tempBtn.setAttribute("aria-pressed", "false");
        }
      }
      renderLegend(mapEngine.state.layers);
    });
  });

  const tempPresets = {
    dana2024: {
      on: { dana2024: true, danaAdam2026: false, discordancia: true, patricova: true },
      off: { dana2024: false, discordancia: false, patricova: false },
      camera: { center: [-0.45, 39.34], zoom: 10.0, pitch: 15, bearing: 0 },
      scale: "municipios",
    },
    adam2026: {
      on: { dana2024: false, danaAdam2026: true, discordancia: true, patricova: true },
      off: { danaAdam2026: false, discordancia: false, patricova: false },
      camera: { center: [-0.06, 38.86], zoom: 11.2, pitch: 20, bearing: 0 },
      scale: "secciones",
    },
    comparar: {
      on: { dana2024: true, danaAdam2026: true, discordancia: true, patricova: true },
      off: { dana2024: false, danaAdam2026: false, discordancia: false, patricova: false },
      camera: { center: [-0.32, 39.12], zoom: 8.35, pitch: 0, bearing: 0 },
      scale: "municipios",
    },
  };

  const tempButtons = document.querySelectorAll("[data-temporal]");
  tempButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.temporal;
      const preset = tempPresets[mode];
      if (!preset) return;
      if (activeTemporalMode === mode) {
        activeTemporalMode = null;
        btn.setAttribute("aria-pressed", "false");
        mapEngine.setLayerVisibility(preset.off);
        syncControls();
        return;
      }
      activeTemporalMode = mode;
      tempButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      mapEngine.setScale(preset.scale);
      mapEngine.setLayerVisibility(preset.on);
      mapEngine.flyTo(preset.camera);
      syncControls();
    });
  });

  // Buscador local dentro del drawer
  const gazetteer = buildGazetteer(municipios);
  const searchInput = document.getElementById("gazetteer-input");
  const searchList = document.getElementById("gazetteer-results");
  let searchTimer;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const q = searchInput.value.trim().toLowerCase();
      if (q.length < 2) {
        searchList.classList.remove("open");
        return;
      }
      const hits = gazetteer.filter((g) => g.label.toLowerCase().includes(q)).slice(0, 7);
      if (!hits.length) {
        searchList.classList.remove("open");
        return;
      }
      searchList.innerHTML = "";
      hits.forEach((hit) => {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = hit.label;
        btn.addEventListener("click", () => {
          mapEngine.setScale(hit.scale);
          mapEngine.flyTo({ center: hit.center, zoom: hit.zoom, pitch: 0, bearing: 0 });
          syncControls();
          searchInput.value = hit.label;
          searchList.classList.remove("open");
        });
        li.appendChild(btn);
        searchList.appendChild(li);
      });
      searchList.classList.add("open");
    }, 110);
  });

  // Diccionario rápido de términos (modal accesible y cerrable con ×, clic fuera o Esc)
  const glossaryModal = document.getElementById("glossary-modal");
  const btnGlossary = document.getElementById("btn-glossary");
  const btnCloseGlossary = document.getElementById("btn-close-glossary");
  const btnCloseGlossaryBottom = document.getElementById("btn-close-glossary-bottom");

  const setGlossaryOpen = (open) => {
    if (!glossaryModal || !btnGlossary) return;
    glossaryModal.hidden = !open;
    btnGlossary.setAttribute("aria-expanded", String(open));
    btnGlossary.classList.toggle("is-active", open);
    if (open) {
      if (btnCloseGlossary) btnCloseGlossary.focus();
      announce("Diccionario de términos abierto.");
    } else {
      btnGlossary.focus();
      announce("Diccionario de términos cerrado.");
    }
  };

  if (btnGlossary && glossaryModal) {
    btnGlossary.addEventListener("click", () => setGlossaryOpen(glossaryModal.hidden));
    if (btnCloseGlossary) btnCloseGlossary.addEventListener("click", () => setGlossaryOpen(false));
    if (btnCloseGlossaryBottom) btnCloseGlossaryBottom.addEventListener("click", () => setGlossaryOpen(false));
    glossaryModal.querySelectorAll("[data-close-glossary]").forEach((el) => {
      el.addEventListener("click", () => setGlossaryOpen(false));
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (glossaryModal && !glossaryModal.hidden) {
        setGlossaryOpen(false);
        return;
      }
      searchList.classList.remove("open");
      mapEngine.closePopup();
      if (!mapEngine.state.freeView) setDrawerOpen(false);
    }
  });

  document.getElementById("chk-relief-flood").addEventListener("change", (e) => relief3D.setShowFlood(e.target.checked));

  // Filtros tabla
  const tblFilter = document.getElementById("table-search-input");
  const tblFocalOnly = document.getElementById("table-focal-only");
  let tblTimer;
  const updateTable = () => renderAccessibleTable(secciones, tblFilter.value, tblFocalOnly.checked);
  tblFilter.addEventListener("input", () => {
    clearTimeout(tblTimer);
    tblTimer = setTimeout(updateTable, 120);
  });
  tblFocalOnly.addEventListener("change", updateTable);
}

bootstrap().catch((err) => {
  const el = document.getElementById("data-provenance");
  if (el) el.textContent = `Error inicializando la aplicación: ${err.message}`;
});
