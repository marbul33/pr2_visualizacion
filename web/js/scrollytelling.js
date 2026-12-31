/**
 * Controlador de Scrollytelling flotante integrado sobre el mapa full-screen.
 * Sincroniza tarjetas limpias en Times New Roman con la cámara, escala y capas.
 */

import { STORY_CHAPTERS } from "./config.js";

export class ScrollytellingController {
  constructor({ onActivateChapter }) {
    this.onActivateChapter = onActivateChapter;
    this.activeIndex = 0;
    this.stepElements = [];
    this.dotElements = [];
  }

  mount(stepsContainerId, dotsContainerId) {
    const stepsEl = document.getElementById(stepsContainerId);
    const dotsEl = document.getElementById(dotsContainerId);
    if (!stepsEl) return;

    stepsEl.innerHTML = "";
    if (dotsEl) dotsEl.innerHTML = "";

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

      const article = document.createElement("article");
      article.className = `story-step${idx === 0 ? " is-active" : ""}`;
      article.id = ch.id;
      article.tabIndex = 0;
      article.dataset.chapterIndex = String(idx);
      article.innerHTML = `
        <div class="step-kicker">${ch.num}</div>
        <h2>${ch.title}</h2>
        <p>${ch.body}</p>
        <div class="step-note"><strong>Dato clave:</strong> ${ch.finding}</div>
        <div class="step-note" style="border-top:0;padding-top:4px;font-style:italic;">${ch.limit}</div>
      `;
      article.addEventListener("click", () => this.activate(idx, false));
      article.addEventListener("focus", () => this.activate(idx, false));
      stepsEl.appendChild(article);
      this.stepElements.push(article);
    });

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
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
