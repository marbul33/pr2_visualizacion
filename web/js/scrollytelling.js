/**
 * Controlador de Scrollytelling Editorial sincronizado con MapLibre GL JS (PR2).
 * Activo por defecto; soporta IntersectionObserver, clics directos y navegación por teclado.
 */

import { STORY_CHAPTERS } from "./config.js";

export class ScrollytellingController {
  constructor({ onActivateChapter }) {
    this.onActivateChapter = onActivateChapter;
    this.activeIndex = 0;
    this.observer = null;
    this.stepElements = [];
    this.pillElements = [];
  }

  mount(stepsContainerId, pillsContainerId) {
    const stepsEl = document.getElementById(stepsContainerId);
    const pillsEl = document.getElementById(pillsContainerId);
    if (!stepsEl || !pillsEl) return;

    stepsEl.innerHTML = "";
    pillsEl.innerHTML = "";

    STORY_CHAPTERS.forEach((ch, idx) => {
      // Pill rápida superior
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = `chapter-pill${idx === 0 ? " is-active" : ""}`;
      pill.textContent = ch.pill;
      pill.setAttribute("aria-label", `Ir al capítulo ${idx + 1}: ${ch.title}`);
      pill.addEventListener("click", () => {
        this.activate(idx, true);
      });
      pillsEl.appendChild(pill);
      this.pillElements.push(pill);

      // Tarjeta narrativa de capítulo
      const article = document.createElement("article");
      article.className = `story-step${idx === 0 ? " is-active" : ""}`;
      article.id = ch.id;
      article.tabIndex = 0;
      article.dataset.chapterIndex = String(idx);
      article.innerHTML = `
        <div class="step-meta">
          <span class="step-num">${ch.num}</span>
          <span class="badge ${ch.badge.cls}">${ch.badge.text}</span>
        </div>
        <h2>${ch.title}</h2>
        <p>${ch.body}</p>
        <div class="step-finding"><strong>Hallazgo trazable:</strong> ${ch.finding}</div>
        <div class="step-limit"><strong>Limitación explícita:</strong> ${ch.limitation}</div>
      `;
      article.addEventListener("click", () => this.activate(idx, false));
      article.addEventListener("focus", () => this.activate(idx, false));
      stepsEl.appendChild(article);
      this.stepElements.push(article);
    });

    // IntersectionObserver para sincronización natural al hacer scroll
    if ("IntersectionObserver" in window) {
      this.observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const idx = Number(entry.target.dataset.chapterIndex);
              if (!Number.isNaN(idx) && idx !== this.activeIndex) {
                this.activate(idx, false);
              }
            }
          });
        },
        { rootMargin: "-28% 0px -45% 0px", threshold: 0.15 }
      );
      this.stepElements.forEach((el) => this.observer.observe(el));
    }

    // Navegación por teclado entre capítulos (Alt + Flecha Abajo / Arriba)
    window.addEventListener("keydown", (e) => {
      if (e.altKey && e.key === "ArrowDown") {
        e.preventDefault();
        this.activate(Math.min(STORY_CHAPTERS.length - 1, this.activeIndex + 1), true);
      } else if (e.altKey && e.key === "ArrowUp") {
        e.preventDefault();
        this.activate(Math.max(0, this.activeIndex - 1), true);
      }
    });
  }

  activate(index, scrollIntoView = false) {
    if (index < 0 || index >= STORY_CHAPTERS.length) return;
    this.activeIndex = index;
    this.stepElements.forEach((el, i) => el.classList.toggle("is-active", i === index));
    this.pillElements.forEach((el, i) => el.classList.toggle("is-active", i === index));
    if (scrollIntoView && this.stepElements[index]) {
      this.stepElements[index].scrollIntoView({ behavior: "smooth", block: "center" });
    }
    this.onActivateChapter(STORY_CHAPTERS[index], index);
  }
}
