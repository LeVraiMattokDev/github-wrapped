import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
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
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const plural = (n, one, many) => (n > 1 ? many : one);
const asOf = dayLabel(data.range.to.slice(0, 10));

// Gros chiffre animé. Le span animé est masqué aux lecteurs d'écran,
// qui lisent la valeur finale dans le span .sr-only.
const big = (n, suffix = "") =>
  `<p class="big"><span aria-hidden="true"><span data-count="${n}">${fmt(n)}</span>${suffix}</span><span class="sr-only">${fmt(n)}${suffix}</span></p>`;

const c = data.commits;
const lastMonth = new Date(data.range.to).getUTCMonth();
const login = esc(data.user.login);

// Chaque slide n'existe que si la donnée existe vraiment.
// deco : grand mot décoratif qui défile derrière le contenu.
const slides = [];

slides.push({
  theme: "intro",
  deco: String(data.year),
  label: "Intro",
  html: `
    <p class="kicker">GitHub ${data.year}</p>
    <h1 class="title">Salut, moi c’est Mathys.</h1>
    <p class="handle"><span class="mono">${login}</span></p>
    <p class="lead">Voilà mon année ${data.year} sur GitHub, en chiffres, jusqu’au ${asOf}.</p>
    <p class="hint"><span class="hint-touch">Tape pour avancer</span><span class="hint-keys">Espace ou flèche droite pour avancer</span></p>`,
});

if (c.total > 0) {
  slides.push({
    theme: "commits",
    deco: "commits",
    label: "Commits",
    html: `
      <p class="kicker">Commits</p>
      ${big(c.total)}
      <p class="lead">commits publics en ${data.year}.</p>
      <ul class="facts">
        <li><strong>${fmt(c.activeDays)}</strong> jours actifs</li>
        <li><strong>${fmt(c.reposTouched)}</strong> repos</li>
        ${c.pullRequests > 0 ? `<li><strong>${fmt(c.pullRequests)}</strong> pull requests</li>` : ""}
      </ul>`,
  });
}

if (c.busiestMonth.commits > 0) {
  const max = Math.max(...c.byMonth);
  const bars = c.byMonth
    .slice(0, lastMonth + 1)
    .map(
      (v, i) => `
      <div class="bar${i === c.busiestMonth.index ? " is-top" : ""}" style="--h:${max ? (v / max) * 100 : 0}%;--i:${i}">
        <span class="bar-track"><span class="bar-fill"></span>${i === c.busiestMonth.index ? `<b>${fmt(v)}</b>` : ""}</span>
        <span class="bar-label">${MONTHS_SHORT[i]}</span>
      </div>`,
    )
    .join("");
  const m = MONTHS[c.busiestMonth.index];
  slides.push({
    theme: "month",
    deco: m,
    label: "Mois le plus chargé",
    html: `
      <p class="kicker">Mois le plus chargé</p>
      <h2 class="title title-xl">${cap(m)}</h2>
      <p class="lead">${fmt(c.busiestMonth.commits)} commits, mon plus gros mois.</p>
      <div class="bars" role="img" aria-label="Commits par mois en ${data.year}, pic en ${m}">${bars}</div>
      ${
        c.busiestDay
          ? `<p class="sub">Le plus gros jour, c’était le ${dayLabel(c.busiestDay.date)}, avec ${fmt(c.busiestDay.commits)} commits.</p>`
          : ""
      }`,
  });
}

if (c.longestStreak.length > 1) {
  const s = c.longestStreak;
  const dots = Array.from({ length: s.length }, (_, i) => `<i style="--i:${i}"></i>`).join("");
  slides.push({
    theme: "streak",
    deco: "série",
    label: "Plus longue série",
    html: `
      <p class="kicker">Plus longue série</p>
      ${big(s.length, `<small>${NBSP}jours</small>`)}
      <p class="lead">d’affilée, avec au moins un commit par jour.</p>
      <div class="dots" aria-hidden="true">${dots}</div>
      <p class="sub">Du ${dayLabel(s.start)} au ${dayLabel(s.end)}.</p>`,
  });
}

if (data.languages.length > 0) {
  const total = data.languages.reduce((sum, l) => sum + l.commits, 0);
  const top = data.languages[0];
  const topPct = Math.round((top.commits / total) * 100);
  const rows = data.languages
    .slice(0, 5)
    .map((l, i) => {
      const pct = Math.round((l.commits / total) * 100);
      return `
        <li class="lang" style="--w:${(l.commits / total) * 100}%;--c:${esc(l.color)};--i:${i}">
          <span class="lang-name">${esc(l.name)}</span>
          <span class="lang-bar"><span></span></span>
          <span class="lang-pct">${pct < 1 ? "<1" : pct}${NBSP}%</span>
        </li>`;
    })
    .join("");
  slides.push({
    theme: "lang",
    deco: top.name,
    label: "Langages",
    html: `
      <p class="kicker">Langage n°1</p>
      <h2 class="title title-xl">${esc(top.name)}</h2>
      ${big(topPct, `<small>${NBSP}%</small>`)}
      <p class="lead">de mes commits de l’année.</p>
      <ul class="langs">${rows}</ul>
      <p class="note">Chaque commit compte pour le langage principal de son repo.</p>`,
  });
}

if (data.topRepos.length > 0) {
  const [top, ...rest] = data.topRepos;
  slides.push({
    theme: "repo",
    deco: repoShort(top.name),
    label: "Repo le plus actif",
    html: `
      <p class="kicker">Repo le plus actif</p>
      <h2 class="title title-repo mono">${esc(repoShort(top.name))}</h2>
      ${big(top.commits)}
      <p class="lead">commits${top.language ? `, en ${esc(top.language)}` : ""}.</p>
      <ol class="rank" start="2">
        ${rest
          .slice(0, 4)
          .map(
            (r, i) =>
              `<li style="--i:${i}"><span class="rank-n">${i + 2}</span><span class="mono">${esc(repoShort(r.name))}</span><span class="rank-v">${fmt(r.commits)}</span></li>`,
          )
          .join("")}
      </ol>`,
  });
}

if (data.newRepos.length > 0) {
  const own = data.newRepos.filter((r) => !r.isFork);
  const forks = data.newRepos.length - own.length;
  const first = own[0] ?? data.newRepos[0];
  const names = own.map((r) => r.name);
  const half = Math.ceil(names.length / 2);
  const row = (list, dir) => {
    const items = list.map((n) => `<li>${esc(n)}</li>`).join("");
    return `<div class="marquee marquee-${dir}"><ul>${items}</ul><ul aria-hidden="true">${items}</ul></div>`;
  };
  slides.push({
    theme: "newrepos",
    deco: "new",
    label: "Nouveaux repos",
    html: `
      <p class="kicker">Nouveaux repos</p>
      ${big(data.newRepos.length)}
      <p class="lead">repos publics créés cette année.</p>
      <p class="sub">${fmt(own.length)} ${plural(own.length, "projet", "projets")} à moi${
        forks > 0 ? ` et ${fmt(forks)} ${plural(forks, "fork", "forks")}` : ""
      }. Le premier, c’était ${esc(first.name)}, en ${MONTHS[new Date(first.createdAt).getUTCMonth()]}.</p>
      <div class="marquees mono">
        <ul class="sr-only">${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
        <div aria-hidden="true">${row(names.slice(0, half), "left")}${row(names.slice(half), "right")}</div>
      </div>`,
  });
}

if (data.stars.thisYear > 0) {
  const s = data.stars;
  const where = s.byRepo[0];
  slides.push({
    theme: "stars",
    deco: "★",
    label: "Étoiles reçues",
    html: `
      <p class="kicker">Étoiles reçues</p>
      <div class="star-row">
        ${big(s.thisYear)}
        <svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3 1.7 9.3l7.2-.9z"/></svg>
      </div>
      <p class="lead">${plural(s.thisYear, "étoile reçue", "étoiles reçues")} en ${data.year}.</p>
      <p class="sub">${
        s.thisYear === 1
          ? `Elle est sur <span class="mono">${esc(where.name)}</span>. Merci à la personne.`
          : `Surtout sur <span class="mono">${esc(where.name)}</span> (${fmt(where.stars)}).`
      }</p>`,
  });
}

// Résumé
const summary = [
  c.total > 0 && { k: "Commits publics", v: fmt(c.total), tone: "lime", wide: true },
  c.activeDays > 0 && { k: "Jours actifs", v: fmt(c.activeDays), tone: "pink" },
  c.longestStreak.length > 1 && { k: "Plus longue série", v: `${fmt(c.longestStreak.length)}${NBSP}j`, tone: "orange" },
  data.languages[0] && { k: "Langage", v: data.languages[0].name, tone: "blue", text: true },
  data.topRepos[0] && { k: "Repo", v: repoShort(data.topRepos[0].name), tone: "green", text: true, mono: true },
  data.newRepos.length > 0 && { k: "Nouveaux repos", v: fmt(data.newRepos.length), tone: "yellow" },
  data.stars.thisYear > 0 && { k: "Étoiles", v: fmt(data.stars.thisYear), tone: "red" },
].filter(Boolean);

const shareText =
  `Mon année GitHub ${data.year} (au ${asOf}) :\n` +
  summary.map(({ k, v }) => `${k} : ${v}`).join("\n") +
  `\n${data.user.url}`;

slides.push({
  theme: "summary",
  deco: String(data.year),
  label: "Résumé",
  html: `
    <p class="kicker">Résumé</p>
    <h2 class="title title-summary">Mon ${data.year} sur GitHub</h2>
    <p class="handle"><span class="mono">${login}</span></p>
    <dl class="tiles">
      ${summary
        .map(
          (s, i) =>
            `<div class="tile tone-${s.tone}${s.wide ? " tile-wide" : ""}${s.text ? " tile-text" : ""}" style="--i:${i}"><dt>${esc(s.k)}</dt><dd${s.mono ? ' class="mono"' : ""}>${esc(s.v)}</dd></div>`,
        )
        .join("")}
    </dl>
    <p class="note">Données publiques, au ${asOf}.</p>
    <div class="actions">
      <button type="button" class="btn" data-action="share">Partager</button>
      <button type="button" class="btn btn-ghost" data-action="restart">Revoir</button>
    </div>
    <p class="status" role="status"></p>`,
});

// Rendu
const app = document.getElementById("app");
app.innerHTML = `
  <header class="chrome">
    <div class="progress" aria-hidden="true">${slides.map(() => `<span><i></i></span>`).join("")}</div>
    <p class="who"><span class="avatar" aria-hidden="true">M</span><span class="mono">${login}</span><span class="who-year">${data.year}</span></p>
  </header>
  ${slides
    .map(
      (s, i) => `
    <section class="slide theme-${s.theme}" aria-roledescription="slide" aria-label="${i + 1} sur ${slides.length} : ${esc(s.label)}" tabindex="-1" hidden>
      <div class="bg" aria-hidden="true">
        <span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>
        <span class="deco"><span>${esc(s.deco)} ${esc(s.deco)} ${esc(s.deco)} ${esc(s.deco)}</span></span>
      </div>
      <div class="stage">${s.html}</div>
    </section>`,
    )
    .join("")}
  <button type="button" class="nav nav-prev" aria-label="Slide précédente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
  <button type="button" class="nav nav-next" aria-label="Slide suivante"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
  <p class="sr-only" aria-live="polite" aria-atomic="true" id="announcer"></p>`;

const sections = [...app.querySelectorAll(".slide")];
const progress = [...app.querySelectorAll(".progress span")];
const announcer = app.querySelector("#announcer");
const navPrev = app.querySelector(".nav-prev");
const navNext = app.querySelector(".nav-next");
let index = -1;

function countUp(el) {
  const target = Number(el.dataset.count);
  if (reduceMotion.matches || target < 2) {
    el.textContent = fmt(target);
    return;
  }
  const duration = Math.min(1600, 700 + target);
  const delay = 250; // laisse le chiffre entrer avant de compter
  const start = performance.now() + delay;
  el.textContent = "0";
  const tick = (now) => {
    const t = Math.max(0, Math.min(1, (now - start) / duration));
    const eased = 1 - Math.pow(1 - t, 4);
    el.textContent = fmt(Math.round(target * eased));
    if (t < 1 && el.isConnected && !el.closest("[hidden]")) requestAnimationFrame(tick);
    else el.textContent = fmt(target);
  };
  requestAnimationFrame(tick);
}

function show(i) {
  // Déjà sur cette slide (début ou fin atteint) : on ne touche à rien,
  // pour garder le scroll, le message de statut et les chiffres.
  const target = Math.max(0, Math.min(slides.length - 1, i));
  if (target === index) return;
  index = target;
  sections.forEach((s, n) => {
    s.hidden = n !== index;
    s.classList.toggle("is-active", n === index);
  });
  progress.forEach((p, n) => {
    p.classList.toggle("done", n < index);
    p.classList.toggle("current", n === index);
  });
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

  announcer.textContent = `Slide ${index + 1} sur ${slides.length} : ${slides[index].label}`;
  history.replaceState(null, "", index === 0 ? location.pathname + location.search : `#${index + 1}`);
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
  if (["ArrowRight", "PageDown", " "].includes(e.key)) {
    e.preventDefault();
    next();
  } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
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

window.addEventListener("hashchange", () => {
  const n = parseInt(location.hash.slice(1), 10) || 1;
  show(n - 1);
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
