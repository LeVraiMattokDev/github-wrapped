import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
// Alias défini dans vite.config.js : src/data/wrapped.json si `npm run wrapped`
// a tourné, sinon src/data/example.json (données de démo).
import data from "wrapped-data";
import "./style.css";

const NBSP = " ";
const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];
const MONTHS_SHORT = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const num = (n) => (Number.isFinite(n) ? n : 0);
const fmt = (n) => num(n).toLocaleString("fr-CH").replace(/[’']/g, NBSP);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const dayLabel = (iso) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${d === 1 ? "1er" : d}${NBSP}${MONTHS[m - 1]}`;
};
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const plural = (n, one, many) => (n > 1 ? many : one);

const user = data.user ?? {};
const loginRaw = user.login || "toi";
const login = esc(loginRaw);
const firstName = esc((user.name?.trim() || loginRaw).split(/\s+/)[0]);
const year = num(data.year) || new Date().getFullYear();
const partial = Boolean(data.partial);
const asOf = data.range?.to ? dayLabel(data.range.to.slice(0, 10)) : "";
const period = partial && asOf ? `en ${year}, jusqu’au ${asOf}` : `en ${year}`;
const lastMonth = data.range?.to ? new Date(data.range.to).getUTCMonth() : 11;

const c = data.contributions ?? {};
const languages = (data.languages ?? []).filter((l) => num(l.commits) > 0);
const topRepos = (data.topRepos ?? []).filter((r) => num(r.commits) > 0);
const newRepos = data.newRepos ?? [];
const stars = data.stars ?? { thisYear: 0, byRepo: [] };
const privateAccess = data.access?.privateRepos;

// Gros chiffre animé. Le span animé est masqué aux lecteurs d'écran,
// qui lisent la valeur finale dans le span .sr-only.
const big = (n, suffix = "") =>
  `<p class="big"><span aria-hidden="true"><span data-count="${num(n)}">${fmt(n)}</span>${suffix}</span><span class="sr-only">${fmt(n)}${suffix}</span></p>`;

// Chaque slide n'existe que si la donnée existe vraiment.
// deco : grand mot décoratif qui défile derrière le contenu.
const slides = [];

slides.push({
  theme: "intro",
  deco: String(year),
  label: "Intro",
  html: `
    <p class="kicker">GitHub ${year}</p>
    <h1 class="title">Salut, moi c’est ${firstName}.</h1>
    <p class="handle"><span class="mono">${login}</span></p>
    <p class="lead">Voilà mon année sur GitHub, ${period}.</p>
    ${
      data.demo
        ? `<p class="sub demo-note">Ce sont des données d’exemple. Lance <span class="mono">npm run wrapped</span> pour voir les tiennes.</p>`
        : ""
    }
    <p class="hint"><span class="hint-touch">Tape pour avancer</span><span class="hint-keys">Espace ou flèche droite pour avancer</span></p>`,
});

if (num(c.total) === 0) {
  slides.push({
    theme: "commits",
    deco: "0",
    label: "Contributions",
    html: `
      <p class="kicker">Contributions</p>
      ${big(0)}
      <p class="lead">contribution ${period}.</p>
      <p class="sub">GitHub n’a rien compté sur la période. Essaie une autre année avec <span class="mono">WRAPPED_YEAR</span>.</p>`,
  });
} else {
  const facts = [
    [c.activeDays, "jour actif", "jours actifs"],
    [c.pullRequests, "pull request", "pull requests"],
    [c.reviews, "review", "reviews"],
    [c.issues, "issue", "issues"],
  ]
    .filter(([n]) => num(n) > 0)
    .map(([n, one, many]) => `<li><strong>${fmt(n)}</strong> ${plural(n, one, many)}</li>`)
    .join("");
  const scope =
    privateAccess === false ? "Repos publics seulement." : privateAccess ? "Repos privés compris." : "";
  // Avec l'historique des commits, le privé est détaillé : on dit combien.
  // Sinon on signale seulement ce que GitHub compte sans le détailler.
  const fb = data.access?.historyFallback;
  const privateCommits = num(c.privateCommits);
  const restricted =
    privateCommits > 0
      ? ` Dont ${fmt(privateCommits)} ${plural(privateCommits, "commit", "commits")} dans des repos privés.`
      : num(c.restricted) > 0 && !(num(fb?.commitsAdded) > 0)
        ? ` ${num(c.commits) > 0 ? "Plus" : "Dont"} ${fmt(c.restricted)} ${plural(c.restricted, "contribution privée", "contributions privées")} que GitHub ne détaille pas.`
        : "";
  const gaps = fb?.incomplete || num(fb?.ssoBlocked) > 0 ? " Une partie de l’historique n’a pas pu être lue." : "";
  const hasCommits = num(c.commits) > 0;
  slides.push({
    theme: "commits",
    deco: hasCommits ? "commits" : "contrib",
    label: hasCommits ? "Commits" : "Contributions",
    html: `
      <p class="kicker">${hasCommits ? "Commits" : "Contributions"}</p>
      ${big(hasCommits ? c.commits : c.total)}
      <p class="lead">${hasCommits ? plural(c.commits, "commit", "commits") : plural(c.total, "contribution", "contributions")} ${period}.</p>
      ${facts ? `<ul class="facts">${facts}</ul>` : ""}
      ${scope || restricted || gaps ? `<p class="note">${(scope + restricted + gaps).trim()}</p>` : ""}`,
  });
}

if (c.busiestMonth && num(c.busiestMonth.count) > 0) {
  const byMonth = (c.byMonth ?? []).map(num);
  const max = Math.max(1, ...byMonth);
  const bm = c.busiestMonth;
  const bars = byMonth
    .slice(0, lastMonth + 1)
    .map(
      (v, i) => `
      <div class="bar${i === bm.index ? " is-top" : ""}" style="--h:${(v / max) * 100}%;--i:${i}">
        <span class="bar-track"><span class="bar-fill"></span>${i === bm.index ? `<b>${fmt(v)}</b>` : ""}</span>
        <span class="bar-label">${MONTHS_SHORT[i]}</span>
      </div>`,
    )
    .join("");
  const m = MONTHS[bm.index];
  slides.push({
    theme: "month",
    deco: m,
    label: "Mois le plus chargé",
    html: `
      <p class="kicker">Mois le plus chargé</p>
      <h2 class="title title-xl">${cap(m)}</h2>
      <p class="lead">${fmt(bm.count)} ${plural(bm.count, "contribution", "contributions")}, mon plus gros mois.</p>
      <div class="bars" role="img" aria-label="Contributions par mois en ${year}, pic en ${m}">${bars}</div>
      ${
        c.busiestDay
          ? `<p class="sub">Le plus gros jour, c’était le ${dayLabel(c.busiestDay.date)}, avec ${fmt(c.busiestDay.count)} ${plural(c.busiestDay.count, "contribution", "contributions")}.</p>`
          : ""
      }`,
  });
}

if (num(c.longestStreak?.length) > 1) {
  const s = c.longestStreak;
  const dots = Array.from({ length: Math.min(s.length, 120) }, (_, i) => `<i style="--i:${Math.min(i, 60)}"></i>`).join("");
  slides.push({
    theme: "streak",
    deco: "série",
    label: "Plus longue série",
    html: `
      <p class="kicker">Plus longue série</p>
      ${big(s.length, `<small>${NBSP}jours</small>`)}
      <p class="lead">d’affilée, avec au moins une contribution par jour.</p>
      <div class="dots" aria-hidden="true">${dots}</div>
      <p class="sub">Du ${dayLabel(s.start)} au ${dayLabel(s.end)}.</p>`,
  });
}

if (languages.length > 0) {
  const total = languages.reduce((sum, l) => sum + num(l.commits), 0);
  const top = languages[0];
  const pctOf = (n) => Math.round((num(n) / total) * 100);
  const rows = languages
    .slice(0, 5)
    .map(
      (l, i) => `
        <li class="lang" style="--w:${(num(l.commits) / total) * 100}%;--c:${esc(l.color || "#888888")};--i:${i}">
          <span class="lang-name">${esc(l.name)}</span>
          <span class="lang-bar"><span></span></span>
          <span class="lang-pct">${pctOf(l.commits) < 1 ? "<1" : pctOf(l.commits)}${NBSP}%</span>
        </li>`,
    )
    .join("");
  slides.push({
    theme: "lang",
    deco: top.name,
    label: "Langages",
    html: `
      <p class="kicker">Langage n°1</p>
      <h2 class="title title-xl">${esc(top.name)}</h2>
      ${big(pctOf(top.commits), `<small>${NBSP}%</small>`)}
      <p class="lead">de mes commits de l’année.</p>
      <ul class="langs">${rows}</ul>
      <p class="note">Chaque commit compte pour le langage principal de son repo.</p>`,
  });
}

if (topRepos.length > 0) {
  const [top, ...rest] = topRepos;
  slides.push({
    theme: "repo",
    deco: top.name,
    label: "Repo le plus actif",
    html: `
      <p class="kicker">Repo le plus actif</p>
      <h2 class="title title-repo mono">${esc(top.name)}</h2>
      ${big(top.commits)}
      <p class="lead">${plural(top.commits, "commit", "commits")}${top.language ? `, en ${esc(top.language)}` : ""}${top.isPrivate ? ". Il est privé" : ""}.</p>
      ${
        rest.length
          ? `<ol class="rank" start="2">
        ${rest
          .slice(0, 4)
          .map(
            (r, i) =>
              `<li style="--i:${i}"><span class="rank-n">${i + 2}</span><span class="mono">${esc(r.name)}</span><span class="rank-v">${fmt(r.commits)}</span></li>`,
          )
          .join("")}
      </ol>`
          : ""
      }`,
  });
}

if (newRepos.length > 0) {
  const own = newRepos.filter((r) => !r.isFork);
  const forks = newRepos.length - own.length;
  const priv = newRepos.filter((r) => r.isPrivate).length;
  const first = own[0] ?? newRepos[0];
  const names = (own.length ? own : newRepos).map((r) => r.name);
  const half = Math.ceil(names.length / 2);
  const row = (list, dir) => {
    if (!list.length) return "";
    // Répète la liste pour que le défilement couvre l'écran même avec peu de repos
    const reps = Math.max(1, Math.ceil(8 / list.length));
    // Les répétitions sont marquées pour être masquées en mouvement réduit.
    const items = Array.from({ length: reps }, (_, r) =>
      list.map((n) => `<li${r > 0 ? ' class="marquee-dup"' : ""}>${esc(n)}</li>`).join(""),
    ).join("");
    return `<div class="marquee marquee-${dir}"><ul>${items}</ul><ul aria-hidden="true">${items}</ul></div>`;
  };
  const parts = [
    own.length > 0 && `${fmt(own.length)} ${plural(own.length, "projet", "projets")} à moi`,
    forks > 0 && `${fmt(forks)} ${plural(forks, "fork", "forks")}`,
  ].filter(Boolean);
  slides.push({
    theme: "newrepos",
    deco: "new",
    label: "Nouveaux repos",
    html: `
      <p class="kicker">Nouveaux repos</p>
      ${big(newRepos.length)}
      <p class="lead">${plural(newRepos.length, "repo créé", "repos créés")} ${period}.</p>
      <p class="sub">${parts.join(" et ")}${priv > 0 ? `, dont ${fmt(priv)} ${plural(priv, "privé", "privés")}` : ""}. Le premier, c’était ${esc(first.name)}, en ${MONTHS[new Date(first.createdAt).getUTCMonth()]}.</p>
      <div class="marquees mono">
        <ul class="sr-only">${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
        <div aria-hidden="true">${row(names.slice(0, half), "left")}${row(names.slice(half), "right")}</div>
      </div>`,
  });
}

if (num(stars.thisYear) > 0) {
  const where = stars.byRepo?.[0];
  slides.push({
    theme: "stars",
    deco: "★",
    label: "Étoiles reçues",
    html: `
      <p class="kicker">Étoiles reçues</p>
      <div class="star-row">
        ${big(stars.thisYear)}
        <svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3 1.7 9.3l7.2-.9z"/></svg>
      </div>
      <p class="lead">${plural(stars.thisYear, "étoile reçue", "étoiles reçues")} ${period}.</p>
      ${
        where
          ? `<p class="sub">${
              stars.thisYear === 1
                ? `Elle est sur <span class="mono">${esc(where.name)}</span>. Merci à la personne.`
                : `Surtout sur <span class="mono">${esc(where.name)}</span> (${fmt(where.stars)}).`
            }</p>`
          : ""
      }`,
  });
}

// Résumé
const topRepo = topRepos[0];
const summary = [
  num(c.commits) > 0
    ? { k: "Commits", v: fmt(c.commits), tone: "lime", wide: true }
    : { k: "Contributions", v: fmt(c.total), tone: "lime", wide: true },
  num(c.activeDays) > 0 && { k: "Jours actifs", v: fmt(c.activeDays), tone: "pink" },
  num(c.longestStreak?.length) > 1 && { k: "Plus longue série", v: `${fmt(c.longestStreak.length)}${NBSP}j`, tone: "orange" },
  languages[0] && { k: "Langage", v: languages[0].name, tone: "blue", text: true },
  topRepo && { k: "Repo", v: topRepo.name, share: topRepo.isPrivate ? "un repo privé" : topRepo.name, tone: "green", text: true, mono: true },
  newRepos.length > 0 && { k: "Nouveaux repos", v: fmt(newRepos.length), tone: "yellow" },
  num(stars.thisYear) > 0 && { k: "Étoiles", v: fmt(stars.thisYear), tone: "red" },
].filter(Boolean);

// Le texte partagé ne contient jamais de nom de repo privé.
const shareText =
  `Mon année GitHub ${year}${partial && asOf ? ` (au ${asOf})` : ""} :\n` +
  summary.map(({ k, v, share }) => `${k} : ${share ?? v}`).join("\n") +
  (user.url ? `\n${user.url}` : "");

slides.push({
  theme: "summary",
  deco: String(year),
  label: "Résumé",
  html: `
    <p class="kicker">Résumé</p>
    <h2 class="title title-summary">Mon ${year} sur GitHub</h2>
    <p class="handle"><span class="mono">${login}</span></p>
    <dl class="tiles">
      ${summary
        .map(
          (s, i) =>
            `<div class="tile tone-${s.tone}${s.wide ? " tile-wide" : ""}${s.text ? " tile-text" : ""}" style="--i:${i}"><dt>${esc(s.k)}</dt><dd${s.mono ? ' class="mono"' : ""}>${esc(s.v)}</dd></div>`,
        )
        .join("")}
    </dl>
    <p class="note">${data.demo ? "Données d’exemple." : `Données GitHub${privateAccess ? ", privé compris" : ""}${partial && asOf ? `, au ${asOf}` : ""}.`}</p>
    <div class="actions">
      <button type="button" class="btn" data-action="share">Partager</button>
      <button type="button" class="btn btn-ghost" data-action="restart">Revoir</button>
    </div>
    <p class="status" role="status"></p>`,
});

// Rendu
const initial = esc((user.name?.trim() || loginRaw)[0]?.toUpperCase() ?? "?");
const avatar = user.avatarUrl
  ? `<img class="avatar" src="${esc(user.avatarUrl)}" alt="" width="30" height="30" />`
  : `<span class="avatar" aria-hidden="true">${initial}</span>`;
document.title = `GitHub ${year} · ${loginRaw}`;

const app = document.getElementById("app");
app.innerHTML = `
  <header class="chrome">
    <div class="progress" aria-hidden="true">${slides.map(() => `<span><i></i></span>`).join("")}</div>
    <p class="who">${avatar}<span class="mono">${login}</span><span class="who-year">${data.demo ? "démo · " : ""}${year}</span></p>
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
        await navigator.share({ title: `GitHub ${year} · ${loginRaw}`, text: shareText });
      } catch (err) {
        if (err?.name !== "AbortError") await copy();
      }
    } else {
      await copy();
    }
  }
});

show((parseInt(location.hash.slice(1), 10) || 1) - 1);
