import data from "./data/wrapped.json";
import "./style.css";

const NBSP = " ";
const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];
const MONTHS_SHORT = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const fmt = (n) => n.toLocaleString("fr-CH").replace(/[’']/g, NBSP);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const repoShort = (full) => full.replace(`${data.user.login}/`, "");
const dayLabel = (iso) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${d === 1 ? "1er" : d}${NBSP}${MONTHS[m - 1]}`;
};
const plural = (n, one, many) => (n > 1 ? many : one);
const asOf = dayLabel(data.range.to.slice(0, 10));
// Le chiffre animé est masqué aux lecteurs d'écran, qui lisent la valeur finale.
const big = (n) =>
  `<span class="big"><span aria-hidden="true" data-count="${n}">${fmt(n)}</span><span class="sr-only">${fmt(n)}</span></span>`;

const c = data.commits;
const lastMonth = new Date(data.range.to).getUTCMonth();

// Chaque slide n'existe que si la donnée existe vraiment.
const slides = [];

slides.push({
  theme: "lime",
  html: `
    <p class="kicker">GitHub · ${data.year}</p>
    <h1 class="title">Salut, moi c’est Mathys.</h1>
    <p class="lead">Sur GitHub je suis <strong>${esc(data.user.login)}</strong>. Voilà ce que mon année ${data.year} donne en chiffres, jusqu’au ${asOf}.</p>
    <p class="hint">Tape ou appuie sur espace pour avancer</p>`,
});

if (c.total > 0) {
  slides.push({
    theme: "blue",
    html: `
      <p class="kicker">Commits</p>
      ${big(c.total)}
      <p class="lead">commits publics en ${data.year}.</p>
      <p class="sub">Sur ${fmt(c.activeDays)} jours, dans ${fmt(c.reposTouched)} repos.${
        c.pullRequests > 0 ? ` Plus ${fmt(c.pullRequests)} pull requests.` : ""
      }</p>`,
  });
}

if (c.busiestMonth.commits > 0) {
  const max = Math.max(...c.byMonth);
  const bars = c.byMonth
    .slice(0, lastMonth + 1)
    .map(
      (v, i) => `
      <div class="bar${i === c.busiestMonth.index ? " is-top" : ""}" style="--h:${max ? (v / max) * 100 : 0}%">
        <span class="bar-track"><span class="bar-fill"></span></span>
        <span class="bar-label" aria-hidden="true">${MONTHS_SHORT[i]}</span>
      </div>`,
    )
    .join("");
  const m = MONTHS[c.busiestMonth.index];
  slides.push({
    theme: "pink",
    html: `
      <p class="kicker">Mois le plus chargé</p>
      <h2 class="title">${m[0].toUpperCase() + m.slice(1)}</h2>
      <p class="lead">${fmt(c.busiestMonth.commits)} commits, le plus gros mois de l’année.</p>
      <div class="bars" role="img" aria-label="Commits par mois en ${data.year}">${bars}</div>
      ${
        c.busiestDay
          ? `<p class="sub">Le plus gros jour, c’était le ${dayLabel(c.busiestDay.date)} avec ${fmt(c.busiestDay.commits)} commits.</p>`
          : ""
      }`,
  });
}

if (c.longestStreak.length > 1) {
  const s = c.longestStreak;
  slides.push({
    theme: "orange",
    html: `
      <p class="kicker">Plus longue série</p>
      ${big(s.length)}
      <p class="lead">jours d’affilée avec au moins un commit.</p>
      <p class="sub">Du ${dayLabel(s.start)} au ${dayLabel(s.end)}.</p>`,
  });
}

if (data.languages.length > 0) {
  const total = data.languages.reduce((sum, l) => sum + l.commits, 0);
  const top = data.languages[0];
  const rows = data.languages
    .slice(0, 5)
    .map((l) => {
      const pct = Math.round((l.commits / total) * 100);
      return `
        <li class="lang" style="--w:${(l.commits / top.commits) * 100}%;--c:${esc(l.color)}">
          <span class="lang-name">${esc(l.name)}</span>
          <span class="lang-bar"><span></span></span>
          <span class="lang-pct">${pct}${NBSP}%</span>
        </li>`;
    })
    .join("");
  slides.push({
    theme: "violet",
    html: `
      <p class="kicker">Langages</p>
      <h2 class="title">${esc(top.name)}</h2>
      <p class="lead">${Math.round((top.commits / total) * 100)}${NBSP}% de mes commits.</p>
      <ul class="langs">${rows}</ul>
      <p class="note">Chaque commit compte pour le langage principal de son repo.</p>`,
  });
}

if (data.topRepos.length > 0) {
  const [top, ...rest] = data.topRepos;
  slides.push({
    theme: "green",
    html: `
      <p class="kicker">Repo le plus actif</p>
      <h2 class="title mono">${esc(repoShort(top.name))}</h2>
      <p class="lead">${fmt(top.commits)} commits${top.language ? `, en ${esc(top.language)}` : ""}.</p>
      <ol class="list" start="2">
        ${rest
          .slice(0, 4)
          .map((r) => `<li><span class="mono">${esc(repoShort(r.name))}</span><span>${fmt(r.commits)}</span></li>`)
          .join("")}
      </ol>`,
  });
}

if (data.newRepos.length > 0) {
  const own = data.newRepos.filter((r) => !r.isFork);
  const forks = data.newRepos.length - own.length;
  slides.push({
    theme: "yellow",
    html: `
      <p class="kicker">Nouveaux repos</p>
      ${big(data.newRepos.length)}
      <p class="lead">repos publics ouverts cette année.</p>
      <p class="sub">${fmt(own.length)} ${plural(own.length, "projet", "projets")} à moi${
        forks > 0 ? `, ${fmt(forks)} ${plural(forks, "fork", "forks")}` : ""
      }. Le premier, ${esc(own[0]?.name ?? data.newRepos[0].name)}, en ${MONTHS[new Date((own[0] ?? data.newRepos[0]).createdAt).getUTCMonth()]}.</p>
      <ul class="chips">${own.map((r) => `<li class="mono">${esc(r.name)}</li>`).join("")}</ul>`,
  });
}

{
  const s = data.stars;
  if (s.thisYear > 0) {
    const where = s.byRepo[0];
    slides.push({
      theme: "red",
      html: `
        <p class="kicker">Étoiles reçues</p>
        ${big(s.thisYear)}
        <p class="lead">${plural(s.thisYear, "étoile reçue", "étoiles reçues")} en ${data.year}.</p>
        <p class="sub">${
          s.thisYear === 1
            ? `Elle est sur <span class="mono">${esc(where.name)}</span>. Merci à la personne.`
            : `Surtout sur <span class="mono">${esc(where.name)}</span> (${fmt(where.stars)}).`
        }</p>`,
    });
  }
}

// Carte résumé
const summaryRows = [
  c.total > 0 && ["Commits publics", fmt(c.total)],
  c.activeDays > 0 && ["Jours actifs", fmt(c.activeDays)],
  c.longestStreak.length > 1 && ["Plus longue série", `${fmt(c.longestStreak.length)}${NBSP}j`],
  data.languages[0] && ["Langage", data.languages[0].name],
  data.topRepos[0] && ["Repo", repoShort(data.topRepos[0].name)],
  data.newRepos.length > 0 && ["Nouveaux repos", fmt(data.newRepos.length)],
  data.stars.thisYear > 0 && ["Étoiles", fmt(data.stars.thisYear)],
].filter(Boolean);

const shareText =
  `Mon année GitHub ${data.year} (au ${asOf}) :\n` +
  summaryRows.map(([k, v]) => `${k} : ${v}`).join("\n") +
  `\n${data.user.url}`;

slides.push({
  theme: "dark",
  html: `
    <div class="card">
      <p class="card-head"><span>${esc(data.user.login)}</span><span>GitHub ${data.year}</span></p>
      <dl class="card-grid">
        ${summaryRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}
      </dl>
      <p class="card-foot">Données publiques, au ${asOf}</p>
    </div>
    <div class="actions">
      <button type="button" class="btn" data-action="share">Partager</button>
      <button type="button" class="btn btn-ghost" data-action="restart">Revoir</button>
    </div>
    <p class="status" role="status"></p>`,
});

// Rendu et navigation
const app = document.getElementById("app");
app.innerHTML = `
  <div class="progress" aria-hidden="true">${slides.map(() => `<span><i></i></span>`).join("")}</div>
  ${slides
    .map(
      (s, i) => `
    <section class="slide theme-${s.theme}" aria-roledescription="slide" aria-label="${i + 1} sur ${slides.length}" tabindex="-1" hidden>
      <div class="slide-inner">${s.html}</div>
    </section>`,
    )
    .join("")}
  <button type="button" class="nav nav-prev" aria-label="Slide précédente"><span aria-hidden="true">‹</span></button>
  <button type="button" class="nav nav-next" aria-label="Slide suivante"><span aria-hidden="true">›</span></button>
  <p class="sr-only" aria-live="polite" aria-atomic="true" id="announcer"></p>`;

const sections = [...app.querySelectorAll(".slide")];
const progress = [...app.querySelectorAll(".progress span")];
const announcer = app.querySelector("#announcer");
const navPrev = app.querySelector(".nav-prev");
const navNext = app.querySelector(".nav-next");
let index = 0;

function countUp(el) {
  const target = Number(el.dataset.count);
  if (reduceMotion.matches || target < 2) {
    el.textContent = fmt(target);
    return;
  }
  const duration = 900;
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(Math.round(target * eased));
    if (t < 1 && el.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function show(i) {
  index = Math.max(0, Math.min(slides.length - 1, i));
  sections.forEach((s, n) => {
    s.hidden = n !== index;
    s.classList.toggle("is-active", n === index);
  });
  progress.forEach((p, n) => p.classList.toggle("done", n <= index));
  document.body.dataset.theme = slides[index].theme;
  const active = sections[index];
  active.scrollTop = 0;
  active.querySelectorAll("[data-count]").forEach(countUp);
  const status = app.querySelector(".status");
  if (status) status.textContent = "";

  // Si le bouton focalisé devient inactif, le focus passe sur la slide.
  const focused = document.activeElement;
  navPrev.disabled = index === 0;
  navNext.disabled = index === slides.length - 1;
  if (focused?.disabled) active.focus({ preventScroll: true });

  const heading = active.querySelector(".kicker, .card-head")?.textContent.trim() ?? "";
  announcer.textContent = `Slide ${index + 1} sur ${slides.length}${heading ? ` : ${heading}` : ""}`;
  history.replaceState(null, "", index === 0 ? location.pathname : `#${index + 1}`);
}

const next = () => show(index + 1);
const prev = () => show(index - 1);

navNext.addEventListener("click", next);
navPrev.addEventListener("click", prev);

// Tap sur la slide : tiers gauche = retour, reste = suivant.
// Un geste qui bouge (scroll, drag) ou un clic sur un contrôle ne change pas de slide.
let tapStart = null;
app.addEventListener("pointerdown", (e) => {
  tapStart = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
});
app.addEventListener("pointercancel", () => {
  tapStart = null;
});
app.addEventListener("pointerup", (e) => {
  const start = tapStart;
  tapStart = null;
  if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) return;
  if (e.target.closest("button, a, input, [data-action]")) return;
  if (!e.target.closest(".slide")) return;
  if (window.getSelection()?.toString()) return;
  if (e.clientX < window.innerWidth * 0.3) prev();
  else next();
});

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest?.("button") && (e.key === " " || e.key === "Enter")) return;
  if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) {
    e.preventDefault();
    next();
  } else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) {
    e.preventDefault();
    prev();
  } else if (e.key === "Home") {
    e.preventDefault();
    show(0);
  } else if (e.key === "End") {
    e.preventDefault();
    show(slides.length - 1);
  }
});

app.addEventListener("click", async (e) => {
  const action = e.target.closest("[data-action]")?.dataset.action;
  if (!action) return;
  const status = app.querySelector(".status");
  if (action === "restart") show(0);
  if (action === "share") {
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(shareText);
        status.textContent = "Résumé copié.";
      } catch {
        status.textContent = "Impossible de partager ici.";
      }
    };
    if (navigator.share) {
      try {
        await navigator.share({ title: `GitHub ${data.year} · ${data.user.login}`, text: shareText });
      } catch (err) {
        if (err?.name !== "AbortError") await copy();
      }
    } else {
      await copy();
    }
  }
});

show((parseInt(location.hash.slice(1), 10) || 1) - 1);
