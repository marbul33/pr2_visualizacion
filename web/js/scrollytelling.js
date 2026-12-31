/**
 * Controlador de Scrollytelling flotante integrado sobre el mapa full-screen.
 * Incluye botón "Reiniciar relato" en el paso final y control rápido en el riel lateral.
 */

import { STORY_CHAPTERS } from "./config.js";

export class ScrollytellingController {
  constructor({ onActivateChapter }) {
    this.onActivateChapter = onActivateChapter;
    this.activeIndex = 0;
    this.stepElements = [];
    this.dotElements = [];
    this.suspended = false;
  }

  suspendFor(ms = 500) {
    this.suspended = true;
    clearTimeout(this._suspendTimer);
    this._suspendTimer = setTimeout(() => {
      this.suspended = false;
    }, ms);
  }

  mount(stepsContainerId, dotsContainerId, calloutBuilder = null) {
    const stepsEl = document.getElementById(stepsContainerId);
    const dotsEl = document.getElementById(dotsContainerId);
    if (!stepsEl) return;

    stepsEl.innerHTML = "";
    if (dotsEl) dotsEl.innerHTML = "";

    if (dotsEl) {
      const restartDot = document.createElement("button");
      restartDot.type = "button";
      restartDot.className = "chapter-restart-dot";
      restartDot.title = "Reiniciar relato (volver al capítulo I)";
      restartDot.setAttribute("aria-label", "Reiniciar relato desde el capítulo 1");
      restartDot.textContent = "↺";
      restartDot.addEventListener("click", () => this.restart());
      dotsEl.appendChild(restartDot);
    }

    STORY_CHAPTERS.forEach((ch, idx) => {
      if (dotsEl) {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = `chapter-dot${idx === 0 ? " is-active" : ""}`;
        dot.title = `${ch.num}: ${ch.title}`;
        dot.setAttribute("aria-label", `Ir a ${ch.num}: ${ch.title}`);
        dot.addEventListener("click", () => this.activate(idx, true));
        dotsEl.appendChild(dot);
        this.dotElements.push(dot);
      }

      const isLast = idx === STORY_CHAPTERS.length - 1;
      const row = document.createElement("div");
      row.className = `story-row${idx === 0 ? " is-active" : ""}`;
      row.id = ch.id;
      row.dataset.chapterIndex = String(idx);

      const article = document.createElement("article");
      article.className = "story-step";
      article.tabIndex = 0;
      article.innerHTML = `
        <div class="step-kicker">${ch.num}</div>
        <h2>${ch.title}</h2>
        <p>${ch.body}</p>
        <div class="step-note"><strong>Dato clave:</strong> ${ch.finding}</div>
        <div class="step-note" style="border-top:0;padding-top:4px;font-style:italic;">${ch.limit}</div>
        ${isLast ? `<button type="button" class="btn-chip btn-restart-inline" data-restart-story>↺ Reiniciar relato</button>` : ""}
      `;
      article.addEventListener("click", (e) => {
        if (e.target && e.target.closest("[data-restart-story]")) return;
        this.activate(idx, false);
      });
      article.addEventListener("focus", () => this.activate(idx, false));
      const restartBtn = article.querySelector("[data-restart-story]");
      if (restartBtn) restartBtn.addEventListener("click", () => this.restart());
      row.appendChild(article);

      // La tarjeta Top-N vive en la misma fila flex que el relato: se mueve igual y se alinea arriba sin fugas.
      if (calloutBuilder) {
        const spec = calloutBuilder(ch.id);
        if (spec) {
          const aside = document.createElement("aside");
          aside.className = `story-callout ${spec.tone}`;
          aside.innerHTML = spec.html;
          row.appendChild(aside);
        }
      }

      stepsEl.appendChild(row);
      this.stepElements.push(row);
    });

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (this.suspended) return;
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const idx = Number(entry.target.dataset.chapterIndex);
              if (!Number.isNaN(idx) && idx !== this.activeIndex) {
                this.activate(idx, false);
              }
            }
          });
        },
        { rootMargin: "-32% 0px -42% 0px", threshold: 0.1 }
      );
      this.stepElements.forEach((el) => observer.observe(el));
    }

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

  restart() {
    this.suspendFor(450);
    this.activate(0, false);
    if (this.stepElements[0]) {
      this.stepElements[0].scrollIntoView({ behavior: "instant", block: "center" });
    }
  }

  activate(index, scrollIntoView = false) {
    if (index < 0 || index >= STORY_CHAPTERS.length) return;
    this.activeIndex = index;
    this.stepElements.forEach((el, i) => el.classList.toggle("is-active", i === index));
    this.dotElements.forEach((el, i) => el.classList.toggle("is-active", i === index));
    if (scrollIntoView && this.stepElements[index]) {
      this.stepElements[index].scrollIntoView({ behavior: "smooth", block: "center" });
    }
    this.onActivateChapter(STORY_CHAPTERS[index], index);
  }
}
