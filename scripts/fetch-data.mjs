// Récupère l'activité GitHub publique de LeVraiMattokDev pour l'année en cours
// et écrit un JSON statique dans src/data/wrapped.json.
//
// Token : GITHUB_TOKEN, sinon `gh auth token`. Il ne sert qu'au quota.
// Tout ce qui vient d'un repo privé est filtré, même si le token y a accès.

import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const LOGIN = "LeVraiMattokDev";
const YEAR = 2026;
const OUT = new URL("../src/data/wrapped.json", import.meta.url);

function getToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execSync("gh auth token", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    throw new Error("Pas de token : définis GITHUB_TOKEN ou connecte-toi avec `gh auth login`.");
  }
}

const token = getToken();

async function gql(query, variables = {}) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data;
}

const now = new Date();
const yearStart = new Date(Date.UTC(YEAR, 0, 1));
const yearEnd = new Date(Date.UTC(YEAR + 1, 0, 1) - 1000);
const rangeEnd = now < yearEnd ? now : yearEnd;

// Une requête par mois : un repo a au plus 31 jours de contributions par mois,
// donc on reste sous la limite de 100 noeuds sans pagination imbriquée.
const MONTH_QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      commitContributionsByRepository(maxRepositories: 100) {
        repository { nameWithOwner url isPrivate primaryLanguage { name color } }
        contributions(first: 100) { totalCount nodes { occurredAt commitCount } }
      }
      pullRequestContributionsByRepository(maxRepositories: 100) {
        repository { isPrivate }
        contributions { totalCount }
      }
    }
  }
}`;

const REPOS_QUERY = `
query($login: String!, $after: String) {
  user(login: $login) {
    login name avatarUrl url createdAt
    repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name nameWithOwner url isPrivate isFork createdAt
        stargazers(first: 100, orderBy: { field: STARRED_AT, direction: DESC }) {
          totalCount
          edges { starredAt node { login } }
        }
      }
    }
  }
}`;

const dayCommits = new Map(); // "YYYY-MM-DD" -> commits
const repoCommits = new Map(); // nameWithOwner -> { commits, url, language, color }
let pullRequests = 0;

for (let m = 0; m < 12; m++) {
  const from = new Date(Date.UTC(YEAR, m, 1));
  if (from > rangeEnd) break;
  const monthEnd = new Date(Date.UTC(YEAR, m + 1, 1) - 1000);
  const to = monthEnd < rangeEnd ? monthEnd : rangeEnd;
  const data = await gql(MONTH_QUERY, { login: LOGIN, from: from.toISOString(), to: to.toISOString() });
  const cc = data.user.contributionsCollection;

  for (const { repository: repo, contributions } of cc.commitContributionsByRepository) {
    if (repo.isPrivate) continue;
    // totalCount compte les commits, les noeuds sont groupés par jour
    const counted = contributions.nodes.reduce((s, n) => s + n.commitCount, 0);
    if (counted !== contributions.totalCount) {
      throw new Error(`Pagination inattendue pour ${repo.nameWithOwner}`);
    }
    const entry = repoCommits.get(repo.nameWithOwner) ?? {
      name: repo.nameWithOwner,
      url: repo.url,
      language: repo.primaryLanguage?.name ?? null,
      color: repo.primaryLanguage?.color ?? null,
      commits: 0,
    };
    for (const node of contributions.nodes) {
      const day = node.occurredAt.slice(0, 10);
      dayCommits.set(day, (dayCommits.get(day) ?? 0) + node.commitCount);
      entry.commits += node.commitCount;
    }
    repoCommits.set(repo.nameWithOwner, entry);
  }
  for (const { repository, contributions } of cc.pullRequestContributionsByRepository) {
    if (!repository.isPrivate) pullRequests += contributions.totalCount;
  }
}

// Repos publics du compte
let user;
const repos = [];
let after = null;
do {
  const data = await gql(REPOS_QUERY, { login: LOGIN, after });
  user = data.user;
  repos.push(...data.user.repositories.nodes.filter((r) => !r.isPrivate));
  after = data.user.repositories.pageInfo.hasNextPage ? data.user.repositories.pageInfo.endCursor : null;
} while (after);

const inYear = (iso) => {
  const d = new Date(iso);
  return d >= yearStart && d <= rangeEnd;
};

// Étoiles reçues cette année sur ses repos publics (hors étoiles qu'il s'est mis lui-même)
let starsThisYear = 0;
const starsByRepo = [];
for (const r of repos) {
  if (r.stargazers.totalCount > r.stargazers.edges.length) {
    throw new Error(`Plus de 100 étoiles sur ${r.name}, pagination à ajouter`);
  }
  const n = r.stargazers.edges.filter((e) => inYear(e.starredAt) && e.node.login !== LOGIN).length;
  starsThisYear += n;
  if (n > 0) starsByRepo.push({ name: r.name, url: r.url, stars: n });
}
starsByRepo.sort((a, b) => b.stars - a.stars);

const newRepos = repos
  .filter((r) => inYear(r.createdAt))
  .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  .map((r) => ({ name: r.name, url: r.url, createdAt: r.createdAt, isFork: r.isFork }));

// Commits
const days = [...dayCommits.entries()].sort(([a], [b]) => a.localeCompare(b));
const totalCommits = days.reduce((s, [, c]) => s + c, 0);

const byMonth = Array.from({ length: 12 }, () => 0);
for (const [day, c] of days) byMonth[Number(day.slice(5, 7)) - 1] += c;
const monthsElapsed = rangeEnd.getUTCMonth() + 1;
const busiestMonthIndex = byMonth.slice(0, monthsElapsed).reduce((best, c, i, arr) => (c > arr[best] ? i : best), 0);

const busiestDay = days.reduce((best, d) => (!best || d[1] > best[1] ? d : best), null);

// Plus longue série de jours consécutifs (UTC) avec au moins un commit public
let longest = { length: 0, start: null, end: null };
let cur = { length: 0, start: null, end: null };
let prev = null;
for (const [day] of days) {
  const t = Date.parse(day + "T00:00:00Z");
  if (prev !== null && t - prev === 86400000) {
    cur.length += 1;
    cur.end = day;
  } else {
    cur = { length: 1, start: day, end: day };
  }
  if (cur.length > longest.length) longest = { ...cur };
  prev = t;
}

// Langages : commits de l'année, rangés selon le langage principal du repo
const langMap = new Map();
for (const r of repoCommits.values()) {
  const key = r.language ?? "Autre";
  const e = langMap.get(key) ?? { name: key, color: r.color ?? "#888888", commits: 0, repos: 0 };
  e.commits += r.commits;
  e.repos += 1;
  langMap.set(key, e);
}
const languages = [...langMap.values()].sort((a, b) => b.commits - a.commits);

const topRepos = [...repoCommits.values()].sort((a, b) => b.commits - a.commits);

const out = {
  generatedAt: now.toISOString(),
  year: YEAR,
  range: { from: yearStart.toISOString(), to: rangeEnd.toISOString() },
  user: { login: user.login, name: user.name, url: user.url, avatarUrl: user.avatarUrl, createdAt: user.createdAt },
  commits: {
    total: totalCommits,
    activeDays: days.length,
    reposTouched: repoCommits.size,
    pullRequests,
    byMonth,
    busiestMonth: { index: busiestMonthIndex, commits: byMonth[busiestMonthIndex] },
    busiestDay: busiestDay && { date: busiestDay[0], commits: busiestDay[1] },
    longestStreak: longest,
  },
  topRepos: topRepos.slice(0, 5),
  languages,
  stars: { thisYear: starsThisYear, byRepo: starsByRepo.slice(0, 5) },
  newRepos,
};

mkdirSync(new URL("../src/data/", import.meta.url), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(
  `OK : ${totalCommits} commits publics, ${days.length} jours actifs, ${repoCommits.size} repos, ` +
    `${starsThisYear} étoiles, ${newRepos.length} nouveaux repos, série ${longest.length} j.`,
);
