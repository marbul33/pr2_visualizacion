/**
 * Controlador principal de la aplicación editorial y técnica PR2.
 * Integra: carga relativa de artefactos verificados, scrollytelling por defecto,
 * comparador temporal, buscador gazetteer local, paleta daltonismo, escena 3D,
 * hallazgos P1–P4 y tabla textual accesible.
 */

import { DATA_PATHS, METRICS_CATALOG, PALETTES, STORY_CHAPTERS } from "./config.js";
import { CartographicMapEngine } from "./map_engine.js";
import { Relief3DEngine } from "./relief_3d.js";
import { ScrollytellingController } from "./scrollytelling.js";

const fmtInt = (n) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 }).format(Number(n || 0));
const fmtDec = (n, d = 1) => new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(n || 0));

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

function renderDataStatus(manifest, findings) {
  const bar = document.getElementById("data-status-bar");
  const isOfficial = manifest.pipeline_mode === "real" && manifest.video_closure_ready === true;
  bar.classList.toggle("is-official", isOfficial);
  bar.classList.toggle("is-mock", !isOfficial);

  const label = isOfficial
    ? `DATOS OFICIALES CONSOLIDADOS · ICV + GVA + INE ADRH + TERRARIUM DEM (${findings.summary_kpis.municipios_cv_analizados} municipios CV · ${findings.summary_kpis.secciones_eje_analizadas} secciones eje · 0 MOCK)`
    : "MODO VALIDACIÓN SINTÉTICA (MOCK) · Ejecute `run_pipeline.py --mode real` antes del cierre final.";

  bar.innerHTML = `
    <div><strong>Estado epistemológico del dataset:</strong> ${label}</div>
    <div style="font-family:var(--font-mono);font-size:0.74rem;">Cálculo métrico: ${manifest.crs_metric || "EPSG:25830"} → Exportación web: ${manifest.crs_export || "EPSG:4326"}</div>
  `;

  // KPIs Hero
  const kpis = findings.summary_kpis;
  const heroGrid = document.getElementById("hero-kpis");
  if (heroGrid && kpis) {
    heroGrid.innerHTML = `
      <div class="kpi-tile">
        <span class="kpi-val">${fmtDec(kpis.huella_dana_2024_ha, 0)} ha</span>
        <span class="kpi-label">Huella DANA Oct. 2024 · ${fmtDec(kpis.tdc_dana_2024_pct, 1)}% fuera PATRICOVA</span>
      </div>
      <div class="kpi-tile">
        <span class="kpi-val">${fmtDec(kpis.huella_dana_adam_2026_ha, 1)} ha</span>
        <span class="kpi-label">Huella DANA Adam 2026 · Eje Oliva–Pego–Els Poblets</span>
      </div>
      <div class="kpi-tile">
        <span class="kpi-val">${fmtInt(kpis.pob_expuesta_eje_padron_hab)} hab.</span>
        <span class="kpi-label">Población expuesta padrón (PROXY areal 25830)</span>
      </div>
      <div class="kpi-tile">
        <span class="kpi-val">${fmtInt(kpis.pob_expuesta_eje_otono_hab)} pers.</span>
        <span class="kpi-label">Carga potencial otoñal eje focal (+${fmtDec(100 * (kpis.pob_expuesta_eje_otono_hab / Math.max(kpis.pob_expuesta_eje_padron_hab, 1) - 1), 1)}%)</span>
      </div>
    `;
  }
}

function renderLegend(metricKey, paletteKey) {
  const spec = METRICS_CATALOG[metricKey] || METRICS_CATALOG.indice_ivsi;
  const colors = PALETTES[paletteKey].choropleth;
  const titleEl = document.getElementById("legend-title");
  const barEl = document.getElementById("legend-bar");
  const labelsEl = document.getElementById("legend-labels");

  const badgeCls = spec.nature === "VERIFICADO" ? "badge-verified" : "badge-proxy";
  titleEl.innerHTML = `${spec.shortLabel} <span class="badge ${badgeCls}" style="margin-left:4px;">${spec.nature}</span>`;
  barEl.innerHTML = colors.map((c) => `<span style="flex:1;background:${c};"></span>`).join("");
  labelsEl.innerHTML = `<span>${fmtInt(spec.stops[0])}</span><span>${fmtInt(spec.stops[2])}</span><span>${fmtInt(spec.stops[5])} ${spec.unit}</span>`;
}

function renderInspector(props, kind = "unit") {
  const el = document.getElementById("inspector-body");
  if (!el || !props) return;

  if (kind === "station") {
    const isCalado = props.tipo_punto === "CALADO_SGRT_2026";
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <strong>${props.nombre}</strong>
        <span class="badge badge-verified">HECHO-BRUTO</span>
      </div>
      <div class="inspector-grid">
        <div class="inspector-item"><span>Red / Fuente</span><strong>${props.red}</strong></div>
        <div class="inspector-item"><span>Episodio</span><strong>${props.id_episodio}</strong></div>
        ${
          isCalado
            ? `<div class="inspector-item"><span>Calado medido SGRT</span><strong>${fmtDec(props.calado_m, 2)} m</strong></div>`
            : `<div class="inspector-item"><span>Acumulado 24h</span><strong>${fmtDec(props.precip_24h_mm, 1)} mm</strong></div>
               <div class="inspector-item"><span>Intensidad pico 1h</span><strong>${fmtDec(props.intensidad_1h_mm, 1)} mm/h</strong></div>`
        }
      </div>
    `;
    announce(`Estación seleccionada: ${props.nombre}`);
    return;
  }

  const impTag =
    props.imputado_flag === true || props.imputado_flag === "true"
      ? `<span class="badge badge-proxy">IMPUTADO: ${props.metodo_imputacion}</span>`
      : `<span class="badge badge-verified">VERIFICADO (0 imputación)</span>`;

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
      <strong>${props.municipio} · ${props.id_unidad}</strong>
      ${impTag}
    </div>
    <div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">${props.comarca} · ${props.cuenca_sector}</div>
    <div class="inspector-grid">
      <div class="inspector-item"><span>IVSI (PROXY 0–100)</span><strong>${fmtDec(props.indice_ivsi, 1)}</strong></div>
      <div class="inspector-item"><span>Discordancia TDC</span><strong>${fmtDec(props.tasa_discordancia_cartografica_pct, 1)} %</strong></div>
      <div class="inspector-item"><span>DANA Adam 2026</span><strong>${fmtDec(props.sup_dana_adam_2026_ha, 2)} ha</strong></div>
      <div class="inspector-item"><span>DANA Oct. 2024</span><strong>${fmtDec(props.sup_dana_2024_ha, 2)} ha</strong></div>
      <div class="inspector-item"><span>Renta hogar (ADRH)</span><strong>${fmtInt(props.renta_media_hogar_eur)} €</strong></div>
      <div class="inspector-item"><span>≥65 años / Unipersonal</span><strong>${fmtDec(props.pct_pob_65_mas, 1)}% / ${fmtDec(props.pct_hogares_unipersonales, 1)}%</strong></div>
      <div class="inspector-item"><span>Pob. expuesta (PROXY)</span><strong>${fmtInt(props.pob_expuesta_estimada_hab)} hab.</strong></div>
      <div class="inspector-item"><span>Carga otoñal (${fmtDec(props.ratio_presion_estacional, 2)}×)</span><strong>${fmtInt(props.pob_potencial_otono_hab)} pers.</strong></div>
    </div>
  `;
  announce(`Unidad seleccionada: ${props.municipio} ${props.id_unidad}, IVSI ${fmtDec(props.indice_ivsi, 1)}, discordancia ${fmtDec(props.tasa_discordancia_cartografica_pct, 1)} por ciento.`);
}

function renderKeyFindings(findings) {
  const grid = document.getElementById("findings-grid");
  if (!grid || !findings.questions) return;
  grid.innerHTML = findings.questions
    .map((q) => {
      const badgeCls = q.nature === "VERIFICADO" ? "badge-verified" : "badge-proxy";
      return `
        <article class="finding-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="badge badge-dim">${q.id}</span>
            <span class="badge ${badgeCls}">${q.nature}</span>
          </div>
          <h3>${q.title}</h3>
          <p>${q.verdict}</p>
          <div class="metric-chips">
            ${q.traceable_metrics.map((m) => `<span class="metric-chip">${m}</span>`).join("")}
          </div>
          <div class="step-limit"><strong>Limitación metodológica:</strong> ${q.limitation}</div>
        </article>
      `;
    })
    .join("");
}

function renderAccessibleTable(seccionesGeojson, filterText = "", onlyFocal = true) {
  const tbody = document.getElementById("accessible-table-body");
  const summaryEl = document.getElementById("table-count-summary");
  if (!tbody) return;

  const q = filterText.trim().toLowerCase();
  const rows = seccionesGeojson.features
    .map((f) => f.properties)
    .filter((p) => (!onlyFocal || p.eje_focal === true))
    .filter((p) => !q || `${p.municipio} ${p.id_unidad} ${p.comarca}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.indice_ivsi) - Number(a.indice_ivsi));

  if (summaryEl) {
    summaryEl.textContent = `Mostrando ${rows.length} secciones censales (CUSEC) ordenadas por IVSI descendente.`;
  }

  tbody.innerHTML = rows
    .map(
      (p) => `
      <tr>
        <td><code>${p.id_unidad}</code></td>
        <td><strong>${p.municipio}</strong></td>
        <td class="num">${fmtInt(p.pob_total_hab)}</td>
        <td class="num">${fmtInt(p.renta_media_hogar_eur)} €</td>
        <td class="num">${fmtDec(p.pct_pob_65_mas, 1)} %</td>
        <td class="num">${fmtDec(p.pct_hogares_unipersonales, 1)} %</td>
        <td class="num">${fmtDec(p.sup_dana_adam_2026_ha, 2)} ha</td>
        <td class="num">${fmtDec(p.tasa_discordancia_cartografica_pct, 1)} %</td>
        <td class="num"><strong>${fmtDec(p.indice_ivsi, 1)}</strong></td>
        <td>${p.imputado_flag ? `<span class="badge badge-proxy">Imputado</span>` : `<span class="badge badge-verified">Verificado</span>`}</td>
      </tr>`
    )
    .join("");
}

function buildGazetteer(municipios, secciones) {
  const items = [
    { label: "Oliva · Marjal de Pego-Oliva (Eje Focal)", center: [-0.115, 38.914], zoom: 12.2, scale: "secciones" },
    { label: "Pego · Corral de Rata / Cabecera Marjal", center: [-0.118, 38.842], zoom: 12.4, scale: "secciones" },
    { label: "Els Poblets · Desembocadura Río Girona", center: [0.016, 38.849], zoom: 13.0, scale: "secciones" },
    { label: "Jávea/Xàbia · Río Gorgos y El Arenal", center: [0.163, 38.789], zoom: 12.2, scale: "secciones" },
    { label: "Paiporta / L'Horta Sud · Rambla del Poyo (DANA 2024)", center: [-0.418, 39.428], zoom: 11.4, scale: "municipios" },
  ];

  municipios.features.forEach((f) => {
    items.push({
      label: `${f.properties.municipio} (${f.properties.comarca}) · Municipio`,
      center: getFeatureCenter(f),
      zoom: f.properties.eje_focal ? 12.0 : 10.8,
      scale: f.properties.eje_focal ? "secciones" : "municipios",
      props: f.properties,
    });
  });

  secciones.features.forEach((f) => {
    if (f.properties.eje_focal) {
      items.push({
        label: `Sección ${f.properties.id_unidad} · ${f.properties.municipio} (IVSI ${fmtDec(f.properties.indice_ivsi, 1)})`,
        center: getFeatureCenter(f),
        zoom: 13.2,
        scale: "secciones",
        props: f.properties,
      });
    }
  });
  return items;
}

async function bootstrap() {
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

  renderDataStatus(manifest, findings);
  renderKeyFindings(findings);
  renderAccessibleTable(secciones, "", true);

  // 1. Inicializar Mapa Principal (MapLibre GL JS + fallback local)
  const mapEngine = new CartographicMapEngine(
    "map-canvas",
    { municipios, secciones, patricova, eventos, estaciones },
    {
      onSelectFeature: (props, kind) => renderInspector(props, kind),
      onWmsStatus: (msg) => {
        const el = document.getElementById("wms-status");
        if (el) el.textContent = msg;
      },
    }
  );
  await mapEngine.init();

  // 2. Inicializar Escena 3D de Relieve
  const relief3D = new Relief3DEngine("relief-3d-canvas", relieve3d, {
    onAnnounce: announce,
    onSelectColumn: (col) => {
      const box = document.getElementById("relief-inspector");
      if (box) {
        box.innerHTML = `
          <strong>${col.municipio} · CUSEC ${col.id_unidad}</strong><br>
          Cota media: <code>${fmtDec(col.altitud_m, 1)} m</code> · IVSI: <code>${fmtDec(col.indice_ivsi, 1)}</code> ·
          TDC: <code>${fmtDec(col.tasa_discordancia_cartografica_pct, 1)}%</code> ·
          DANA Adam: <code>${fmtDec(col.sup_dana_adam_2026_ha, 2)} ha</code>
        `;
      }
      announce(`Columna 3D seleccionada: ${col.municipio}, cota ${col.altitud_m} metros, IVSI ${col.indice_ivsi}.`);
    },
  });
  relief3D.init();

  // 3. Sincronizar controles UI con el estado del mapa
  const metricSelect = document.getElementById("metric-select");
  const scaleSelect = document.getElementById("scale-select");
  const syncControlsFromState = () => {
    metricSelect.value = mapEngine.state.metric;
    scaleSelect.value = mapEngine.state.scale;
    document.getElementById("chk-patricova").checked = mapEngine.state.layers.patricova;
    document.getElementById("chk-dana2024").checked = mapEngine.state.layers.dana2024;
    document.getElementById("chk-adam2026").checked = mapEngine.state.layers.danaAdam2026;
    document.getElementById("chk-discordancia").checked = mapEngine.state.layers.discordancia;
    document.getElementById("chk-estaciones").checked = mapEngine.state.layers.estaciones;
    renderLegend(mapEngine.state.metric, mapEngine.state.palette);
  };

  // 4. Montar Scrollytelling Editorial por defecto
  const scrolly = new ScrollytellingController({
    onActivateChapter: (chapter) => {
      mapEngine.applyChapterState(chapter);
      syncControlsFromState();
      announce(`Capítulo ${chapter.num}: ${chapter.title}`);
    },
  });
  scrolly.mount("story-steps", "chapter-nav-mini");
  mapEngine.applyChapterState(STORY_CHAPTERS[0]);
  syncControlsFromState();

  // Mostrar primera unidad focal destacada en el inspector inicial
  const topFocal = secciones.features.find((f) => f.properties.id_unidad === "4618104001") || secciones.features[0];
  if (topFocal) renderInspector(topFocal.properties, "unit");

  // 5. Eventos de controles del visor (visor.gva+ pulido)
  metricSelect.addEventListener("change", (e) => {
    mapEngine.setMetric(e.target.value);
    renderLegend(e.target.value, mapEngine.state.palette);
  });

  scaleSelect.addEventListener("change", (e) => {
    mapEngine.setScale(e.target.value);
  });

  ["patricova", "dana2024", "danaAdam2026", "discordancia", "estaciones"].forEach((key) => {
    const idMap = {
      patricova: "chk-patricova",
      dana2024: "chk-dana2024",
      danaAdam2026: "chk-adam2026",
      discordancia: "chk-discordancia",
      estaciones: "chk-estaciones",
    };
    document.getElementById(idMap[key]).addEventListener("change", (e) => {
      mapEngine.setLayerVisibility({ [key]: e.target.checked });
    });
  });

  document.getElementById("chk-wms-icv").addEventListener("change", (e) => {
    mapEngine.setWmsEnabled(e.target.checked);
  });

  document.getElementById("opacity-slider").addEventListener("input", (e) => {
    mapEngine.setOverlayOpacity(Number(e.target.value));
  });

  // Comparador temporal rápido (DANA Oct 2024 vs DANA Adam Oct 2026 vs Comparativa)
  const tempButtons = document.querySelectorAll("[data-temporal]");
  tempButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.temporal;
      tempButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      if (mode === "dana2024") {
        mapEngine.setScale("municipios");
        mapEngine.setMetric("sup_dana_2024_ha");
        mapEngine.setLayerVisibility({ dana2024: true, danaAdam2026: false, discordancia: true, patricova: true });
        mapEngine.flyTo({ center: [-0.43, 39.34], zoom: 9.8, pitch: 20, bearing: 0 });
      } else if (mode === "adam2026") {
        mapEngine.setScale("secciones");
        mapEngine.setMetric("sup_dana_adam_2026_ha");
        mapEngine.setLayerVisibility({ dana2024: false, danaAdam2026: true, discordancia: true, patricova: true });
        mapEngine.flyTo({ center: [-0.04, 38.86], zoom: 11.3, pitch: 30, bearing: 8 });
      } else {
        mapEngine.setScale("secciones");
        mapEngine.setMetric("tasa_discordancia_cartografica_pct");
        mapEngine.setLayerVisibility({ dana2024: true, danaAdam2026: true, discordancia: true, patricova: true });
        mapEngine.flyTo({ center: [-0.02, 38.86], zoom: 10.6, pitch: 35, bearing: 0 });
      }
      syncControlsFromState();
      announce(`Comparador temporal activado en modo ${btn.textContent}.`);
    });
  });

  // Conmutador Modo Scrollytelling vs Modo Exploración Libre (visor.gva+)
  const layoutEl = document.getElementById("scrolly-layout");
  const modeBtn = document.getElementById("btn-toggle-explorer");
  modeBtn.addEventListener("click", () => {
    const isExplorer = layoutEl.classList.toggle("explorer-mode");
    modeBtn.setAttribute("aria-pressed", String(isExplorer));
    modeBtn.textContent = isExplorer ? "Volver a Narrativa Editorial" : "Modo Explorador Completo";
    if (mapEngine.map) setTimeout(() => mapEngine.map.resize(), 120);
    announce(isExplorer ? "Modo explorador cartográfico ampliado." : "Narrativa editorial scrollytelling restaurada.");
  });

  // Conmutador Paleta Daltonismo (Cividis / Okabe-Ito)
  const cbBtn = document.getElementById("btn-palette-cb");
  cbBtn.addEventListener("click", () => {
    const nextCb = !document.body.classList.contains("palette-cb");
    document.body.classList.toggle("palette-cb", nextCb);
    cbBtn.setAttribute("aria-pressed", String(nextCb));
    const palKey = nextCb ? "colorblind" : "scientific";
    mapEngine.setPalette(palKey);
    relief3D.setPalette(palKey);
    renderLegend(mapEngine.state.metric, palKey);
    announce(`Paleta cambiada a ${PALETTES[palKey].name}.`);
  });

  // Buscador local instantáneo (Gazetteer sin límite HTTP 429)
  const gazetteer = buildGazetteer(municipios, secciones);
  const searchInput = document.getElementById("gazetteer-input");
  const searchList = document.getElementById("gazetteer-results");

  searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim().toLowerCase();
    if (q.length < 2) {
      searchList.classList.remove("open");
      searchList.innerHTML = "";
      return;
    }
    const hits = gazetteer.filter((g) => g.label.toLowerCase().includes(q)).slice(0, 8);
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
        mapEngine.flyTo({ center: hit.center, zoom: hit.zoom, pitch: 28, bearing: 0 });
        if (hit.props) renderInspector(hit.props, "unit");
        syncControlsFromState();
        searchInput.value = hit.label;
        searchList.classList.remove("open");
      });
      li.appendChild(btn);
      searchList.appendChild(li);
    });
    searchList.classList.add("open");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") searchList.classList.remove("open");
  });

  // Controles de la Escena 3D
  document.getElementById("relief-metric-select").addEventListener("change", (e) => {
    relief3D.setMetric(e.target.value);
    announce(`Escena 3D actualizada a métrica ${e.target.options[e.target.selectedIndex].text}.`);
  });
  document.getElementById("relief-exag-slider").addEventListener("input", (e) => {
    document.getElementById("relief-exag-val").textContent = `${Number(e.target.value).toFixed(1)}×`;
    relief3D.setExaggeration(e.target.value);
  });
  document.querySelectorAll("[data-preset-3d]").forEach((btn) => {
    btn.addEventListener("click", () => relief3D.applyPreset(btn.dataset.preset3d));
  });

  // Filtros de tabla accesible
  const tblFilter = document.getElementById("table-search-input");
  const tblFocalOnly = document.getElementById("table-focal-only");
  const updateTable = () => renderAccessibleTable(secciones, tblFilter.value, tblFocalOnly.checked);
  tblFilter.addEventListener("input", updateTable);
  tblFocalOnly.addEventListener("change", updateTable);
}

bootstrap().catch((err) => {
  const bar = document.getElementById("data-status-bar");
  if (bar) {
    bar.className = "data-status-bar is-mock";
    bar.textContent = `Error inicializando la aplicación: ${err.message}`;
  }
});
