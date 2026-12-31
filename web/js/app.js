/**
 * Controlador principal PR2.
 * - Mapa base gris con ciudades visibles (claro / oscuro).
 * - Sin jerga de "variable en coropleta".
 * - Botón flotante "Vista libre" (limpia el relato y despliega Capas a pantalla completa).
 * - Botón "Centrar vista" para recuperar norte/inclinación/zoom originales en 1 clic.
 * - Diorama 3D estilo Rayshader con huella real DANA Adam 2026.
 */

import { DATA_PATHS, FREE_VIEW_CAMERA, HOME_CAMERA, STORY_CHAPTERS } from "./config.js";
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

function renderProvenance(manifest, findings) {
  const el = document.getElementById("data-provenance");
  if (!el) return;
  const isOfficial = manifest.pipeline_mode === "real" && manifest.video_closure_ready === true;
  el.textContent = isOfficial
    ? `DATOS OFICIALES CONSOLIDADOS · ICV, GVA, INE ADRH y DEM (${findings.summary_kpis.municipios_cv_analizados} municipios · ${findings.summary_kpis.secciones_eje_analizadas} secciones censales)`
    : "Modo de validación sintética (MOCK).";
}

function renderLegend(layers) {
  const box = document.getElementById("map-legend");
  if (!box) return;
  const items = [];
  if (layers.dana2024) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--dana-2024);"></span>Huella DANA 2024</div>`);
  if (layers.danaAdam2026) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--dana-adam);"></span>Huella DANA Adam 2026</div>`);
  if (layers.discordancia) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--discordance);"></span>Fuera de PATRICOVA</div>`);
  if (layers.patricova) items.push(`<div class="legend-item"><span class="swatch" style="background:#5b84a1;"></span>PATRICOVA oficial</div>`);
  if (layers.estaciones) items.push(`<div class="legend-item"><span class="swatch" style="background:var(--dana-adam);border-radius:50%;"></span>Estaciones y calados</div>`);
  box.innerHTML = items.length ? items.join("") : `<div class="legend-item">Sin capas superpuestas</div>`;
}

function renderInspector(props, kind = "unit") {
  const card = document.getElementById("map-inspector");
  const body = document.getElementById("inspector-body");
  if (!card || !body || !props) return;

  if (kind === "station") {
    const isCalado = props.tipo_punto === "CALADO_SGRT_2026";
    body.innerHTML = `
      <div class="inspector-top">
        <strong>${props.nombre}</strong>
        <button type="button" class="icon-close" data-close-inspector aria-label="Cerrar ficha">×</button>
      </div>
      <div class="inspector-grid">
        <div class="inspector-item"><span>Fuente</span><strong>${props.red}</strong></div>
        <div class="inspector-item"><span>Episodio</span><strong>${props.id_episodio}</strong></div>
        ${
          isCalado
            ? `<div class="inspector-item"><span>Calado SGRT</span><strong>${fmtDec(props.calado_m, 2)} m</strong></div>`
            : `<div class="inspector-item"><span>Acumulado 24 h</span><strong>${fmtDec(props.precip_24h_mm, 1)} mm</strong></div>
               <div class="inspector-item"><span>Máxima 1 h</span><strong>${fmtDec(props.intensidad_1h_mm, 1)} mm/h</strong></div>`
        }
      </div>
    `;
  } else {
    body.innerHTML = `
      <div class="inspector-top">
        <div>
          <strong>${props.municipio}</strong>
          <div style="font-size:0.78rem;color:var(--ink-muted);">${props.comarca} · ${props.id_unidad}</div>
        </div>
        <button type="button" class="icon-close" data-close-inspector aria-label="Cerrar ficha">×</button>
      </div>
      <div class="inspector-grid">
        <div class="inspector-item"><span>DANA Adam 2026</span><strong>${fmtDec(props.sup_dana_adam_2026_ha, 2)} ha</strong></div>
        <div class="inspector-item"><span>DANA Oct. 2024</span><strong>${fmtDec(props.sup_dana_2024_ha, 2)} ha</strong></div>
        <div class="inspector-item"><span>Fuera PATRICOVA</span><strong>${fmtDec(props.tasa_discordancia_cartografica_pct, 1)} %</strong></div>
        <div class="inspector-item"><span>Índice IVSI (proxy)</span><strong>${fmtDec(props.indice_ivsi, 1)}</strong></div>
        <div class="inspector-item"><span>Renta hogar (ADRH)</span><strong>${fmtInt(props.renta_media_hogar_eur)} €</strong></div>
        <div class="inspector-item"><span>≥ 65 años / Unipersonal</span><strong>${fmtDec(props.pct_pob_65_mas, 1)}% / ${fmtDec(props.pct_hogares_unipersonales, 1)}%</strong></div>
      </div>
      <div style="margin-top:8px;font-size:0.76rem;color:var(--ink-muted);font-style:italic;">
        ${props.imputado_flag ? `Renta imputada (${props.metodo_imputacion}).` : "Dato censal verificado sin imputación."}
      </div>
    `;
  }

  const closeBtn = body.querySelector("[data-close-inspector]");
  if (closeBtn) closeBtn.addEventListener("click", () => { card.hidden = true; });
  card.hidden = false;
  announce(`Ficha abierta: ${props.municipio || props.nombre}`);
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
        <td class="num">${fmtInt(p.pob_total_hab)}</td>
        <td class="num">${fmtInt(p.renta_media_hogar_eur)} €</td>
        <td class="num">${fmtDec(p.pct_pob_65_mas, 1)} %</td>
        <td class="num">${fmtDec(p.pct_hogares_unipersonales, 1)} %</td>
        <td class="num">${fmtDec(p.sup_dana_adam_2026_ha, 2)} ha</td>
        <td class="num">${fmtDec(p.tasa_discordancia_cartografica_pct, 1)} %</td>
        <td class="num"><strong>${fmtDec(p.indice_ivsi, 1)}</strong></td>
        <td>${p.imputado_flag ? "Imputado" : "Verificado"}</td>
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

// Sin caché de posición ni de filtros al recargar (F5 siempre arranca en la portada y relato limpio)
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

  renderProvenance(manifest, findings);
  renderKeyFindings(findings);
  renderAccessibleTable(secciones, "", true);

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

  // Relieve 3D estilo Rayshader con la huella real DANA Adam 2026 proyectada
  const relief3D = new Relief3DEngine("relief-3d-canvas", relieve3d, eventos, { onAnnounce: announce });
  relief3D.init();

  const scaleSelect = document.getElementById("scale-select");
  const syncControls = () => {
    scaleSelect.value = mapEngine.state.scale;
    document.getElementById("chk-patricova").checked = mapEngine.state.layers.patricova;
    document.getElementById("chk-dana2024").checked = mapEngine.state.layers.dana2024;
    document.getElementById("chk-adam2026").checked = mapEngine.state.layers.danaAdam2026;
    document.getElementById("chk-discordancia").checked = mapEngine.state.layers.discordancia;
    document.getElementById("chk-estaciones").checked = mapEngine.state.layers.estaciones;
    renderLegend(mapEngine.state.layers);
  };

  // Scrollytelling flotante (se pausa automáticamente en Vista libre)
  const scrolly = new ScrollytellingController({
    onActivateChapter: (chapter) => {
      if (mapEngine.state.freeView) return;
      mapEngine.applyChapterState(chapter);
      syncControls();
      announce(`${chapter.num}: ${chapter.title}`);
    },
  });
  scrolly.mount("story-steps", "chapter-dots");
  mapEngine.applyChapterState(STORY_CHAPTERS[0]);
  syncControls();

  // Botón de la portada para iniciar suavemente el relato
  const coverScreen = document.getElementById("cover-screen");
  const topbar = document.getElementById("topbar");
  const btnStartStory = document.getElementById("btn-start-story");
  if (btnStartStory) {
    btnStartStory.addEventListener("click", () => {
      storyBand.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // Visibilidad del HUD (oculto en la portada limpia y en secciones inferiores de papel)
  const storyBand = document.getElementById("story-band");
  const legendEl = document.getElementById("map-legend");
  const dotsEl = document.getElementById("chapter-dots");
  const floatingActions = document.getElementById("floating-map-actions");
  const toggleOverlayChrome = () => {
    if (mapEngine.state.freeView) {
      topbar.classList.remove("is-hidden");
      legendEl.classList.remove("is-hidden");
      floatingActions.classList.remove("is-hidden");
      return;
    }
    const coverBottom = coverScreen ? coverScreen.getBoundingClientRect().bottom : 0;
    const pastCover = coverBottom <= 140;
    const rect = storyBand.getBoundingClientRect();
    const inStory = pastCover && rect.bottom > 180;

    topbar.classList.toggle("is-hidden", !pastCover);
    legendEl.classList.toggle("is-hidden", !inStory);
    floatingActions.classList.toggle("is-hidden", !inStory);
    if (dotsEl) dotsEl.classList.toggle("is-hidden", !inStory);
  };
  window.addEventListener("scroll", toggleOverlayChrome, { passive: true });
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

  // Limpia filtros/controles del drawer y ficha contextual
  const resetFilterInputs = () => {
    document.getElementById("chk-wms-icv").checked = false;
    document.getElementById("chk-palette-cb").checked = false;
    document.body.classList.remove("palette-cb");
    mapEngine.setPalette("editorial");
    document.getElementById("opacity-slider").value = "0.65";
    document.getElementById("gazetteer-input").value = "";
    document.getElementById("gazetteer-results").classList.remove("open");
    document.getElementById("map-inspector").hidden = true;
    document.querySelectorAll("[data-temporal]").forEach((b) => b.setAttribute("aria-pressed", "false"));
  };

  // Botón flotante prominente "Vista libre" + 3er botón "Limpiar filtros" (solo en Vista libre)
  const btnFreeView = document.getElementById("btn-free-view");
  const btnClearFilters = document.getElementById("btn-clear-filters");

  const setFreeView = (enable, resetToStoryStart = true) => {
    document.body.classList.toggle("free-view", enable);
    mapEngine.setFreeView(enable);
    btnFreeView.textContent = enable ? "Volver al relato" : "Vista libre";
    btnFreeView.setAttribute("aria-pressed", String(enable));
    btnClearFilters.hidden = !enable;
    setDrawerOpen(enable);
    if (mapEngine.map) setTimeout(() => mapEngine.map.resize(), 80);
    if (enable) {
      mapEngine.clearAllLayers();
      resetFilterInputs();
      mapEngine.resetView(FREE_VIEW_CAMERA);
      syncControls();
      announce("Vista libre activada. Todas las capas deseleccionadas y panel de capas desplegado.");
    } else {
      resetFilterInputs();
      if (resetToStoryStart) {
        // Siempre que se vuelve de Vista libre a Relato: reiniciar al Capítulo I y vista principal
        scrolly.activate(0, false);
        mapEngine.resetView(HOME_CAMERA);
        syncControls();
        storyBand.scrollIntoView({ behavior: "auto", block: "start" });
      }
      toggleOverlayChrome();
      announce("Relato reiniciado al capítulo I.");
    }
  };
  btnFreeView.addEventListener("click", () => setFreeView(!mapEngine.state.freeView));

  // Hacer que Relieve 3D, Hallazgos, Datos y el título salgan de Vista libre automáticamente
  document.querySelectorAll('.topbar a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (e) => {
      if (!mapEngine.state.freeView) return;
      const targetId = link.getAttribute("href");
      const targetEl = targetId ? document.querySelector(targetId) : null;
      if (!targetEl) return;
      e.preventDefault();
      setFreeView(false, false);
      requestAnimationFrame(() => {
        if (targetId === "#story-band") {
          storyBand.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });
  });

  // 3er botón solo visible en Vista libre: "Limpiar filtros" (deja el mapa totalmente desnudo)
  btnClearFilters.addEventListener("click", () => {
    mapEngine.clearAllLayers();
    resetFilterInputs();
    syncControls();
    announce("Filtros limpiados. Mapa base desnudo.");
  });

  // Botón flotante "Centrar vista" (recupera norte arriba, sin inclinación y zoom original)
  document.getElementById("btn-reset-view").addEventListener("click", () => {
    mapEngine.resetView(HOME_CAMERA);
    announce("Vista del mapa centrada a la posición original.");
  });

  // Switch animado Sol / Luna (cambia UI, mapa base Esri gris claro/oscuro y maqueta 3D)
  const btnTheme = document.getElementById("btn-theme");
  btnTheme.addEventListener("click", () => {
    const isDark = document.body.classList.toggle("theme-dark");
    const themeKey = isDark ? "dark" : "light";
    btnTheme.setAttribute("aria-checked", String(isDark));
    mapEngine.setTheme(themeKey);
    relief3D.setTheme(themeKey);
    announce(isDark ? "Modo oscuro activado." : "Modo claro activado.");
  });

  // Paleta segura para daltonismo
  document.getElementById("chk-palette-cb").addEventListener("change", (e) => {
    const on = e.target.checked;
    document.body.classList.toggle("palette-cb", on);
    mapEngine.setPalette(on ? "colorblind" : "editorial");
  });

  // Escala, capas, opacidad y WMS ICV
  scaleSelect.addEventListener("change", (e) => mapEngine.setScale(e.target.value));
  const layerMap = {
    patricova: "chk-patricova",
    dana2024: "chk-dana2024",
    danaAdam2026: "chk-adam2026",
    discordancia: "chk-discordancia",
    estaciones: "chk-estaciones",
  };
  Object.entries(layerMap).forEach(([key, id]) => {
    document.getElementById(id).addEventListener("change", (e) => {
      mapEngine.setLayerVisibility({ [key]: e.target.checked });
      renderLegend(mapEngine.state.layers);
    });
  });

  document.getElementById("chk-wms-icv").addEventListener("change", (e) => mapEngine.setWmsEnabled(e.target.checked));
  document.getElementById("opacity-slider").addEventListener("input", (e) => mapEngine.setOverlayOpacity(Number(e.target.value)));

  // Comparador temporal
  const tempButtons = document.querySelectorAll("[data-temporal]");
  tempButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.temporal;
      tempButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      if (mode === "dana2024") {
        mapEngine.setScale("municipios");
        mapEngine.setLayerVisibility({ dana2024: true, danaAdam2026: false, discordancia: true, patricova: true });
        mapEngine.flyTo({ center: [-0.45, 39.34], zoom: 10.0, pitch: 15, bearing: 0 });
      } else if (mode === "adam2026") {
        mapEngine.setScale("secciones");
        mapEngine.setLayerVisibility({ dana2024: false, danaAdam2026: true, discordancia: true, patricova: true });
        mapEngine.flyTo({ center: [-0.06, 38.86], zoom: 11.2, pitch: 20, bearing: 0 });
      } else {
        mapEngine.setScale("secciones");
        mapEngine.setLayerVisibility({ dana2024: true, danaAdam2026: true, discordancia: true, patricova: true });
        mapEngine.flyTo({ center: [-0.04, 38.86], zoom: 10.4, pitch: 0, bearing: 0 });
      }
      syncControls();
    });
  });

  // Buscador local dentro del drawer
  const gazetteer = buildGazetteer(municipios);
  const searchInput = document.getElementById("gazetteer-input");
  const searchList = document.getElementById("gazetteer-results");
  searchInput.addEventListener("input", () => {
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
        if (hit.props) renderInspector(hit.props, "unit");
        syncControls();
        searchInput.value = hit.label;
        searchList.classList.remove("open");
      });
      li.appendChild(btn);
      searchList.appendChild(li);
    });
    searchList.classList.add("open");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      searchList.classList.remove("open");
      if (!mapEngine.state.freeView) setDrawerOpen(false);
    }
  });

  // Controles de la maqueta 3D Rayshader (solo huella y altura; doble clic o R para centrar)
  document.getElementById("chk-relief-flood").addEventListener("change", (e) => relief3D.setShowFlood(e.target.checked));
  document.getElementById("relief-exag-slider").addEventListener("input", (e) => relief3D.setExaggeration(e.target.value));

  // Filtros tabla
  const tblFilter = document.getElementById("table-search-input");
  const tblFocalOnly = document.getElementById("table-focal-only");
  const updateTable = () => renderAccessibleTable(secciones, tblFilter.value, tblFocalOnly.checked);
  tblFilter.addEventListener("input", updateTable);
  tblFocalOnly.addEventListener("change", updateTable);
}

bootstrap().catch((err) => {
  const el = document.getElementById("data-provenance");
  if (el) el.textContent = `Error inicializando la aplicación: ${err.message}`;
});
