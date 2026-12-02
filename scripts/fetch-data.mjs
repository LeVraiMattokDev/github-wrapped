// Fetches the GitHub activity of the authenticated user (the "viewer"),
// public AND private when the token allows it, and writes src/data/wrapped.json.
//
// Token: GITHUB_TOKEN (from the environment or .env), otherwise `gh auth token`.
// The token is only used here, in Node. It is never written to disk or sent to the browser.
// src/data/wrapped.json is gitignored: it can contain private repo names and stats.
//
// Year: WRAPPED_YEAR=2025 (defaults to the current year).

import { execSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = new URL("../src/data/wrapped.json", import.meta.url);
const API = "https://api.github.com/graphql";

class UserError extends Error {}

function fail(message) {
  throw new UserError(message);
}

process.on("uncaughtException", (err) => {
  if (err instanceof UserError) {
    console.error(`\n✖ ${err.message}\n`);
  } else {
    console.error("\n✖ Unexpected error while fetching your GitHub data:\n", err);
  }
  process.exit(1);
});

// ---------- Config ----------

if (existsSync(`${ROOT}.env`)) {
  try {
    process.loadEnvFile(`${ROOT}.env`);
  } catch (err) {
    fail(`Could not read .env: ${err.message}`);
  }
}

function getToken() {
  const fromEnv = process.env.GITHUB_TOKEN?.trim();
  if (fromEnv) return { token: fromEnv, source: "GITHUB_TOKEN" };
  try {
    const t = execSync("gh auth token", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (t) return { token: t, source: "gh auth token" };
  } catch {
    // gh not installed or not logged in
  }
  fail(
    "No GitHub token found.\n" +
      "  Either copy .env.example to .env and set GITHUB_TOKEN (scopes: read:user, repo),\n" +
      "  or install the GitHub CLI and run `gh auth login`.",
  );
}

const now = new Date();
const currentYear = now.getUTCFullYear();
const YEAR = process.env.WRAPPED_YEAR ? Number(process.env.WRAPPED_YEAR) : currentYear;
if (!Number.isInteger(YEAR) || YEAR < 2008 || YEAR > currentYear) {
  fail(`WRAPPED_YEAR must be a year between 2008 and ${currentYear} (got "${process.env.WRAPPED_YEAR}").`);
}

const yearStart = new Date(Date.UTC(YEAR, 0, 1));
const yearEnd = new Date(Date.UTC(YEAR + 1, 0, 1) - 1000);
const partial = now < yearEnd;
const rangeEnd = partial ? now : yearEnd;
const inYear = (iso) => {
  const d = new Date(iso);
  return d >= yearStart && d <= rangeEnd;
};

// ---------- GraphQL ----------

const { token, source } = getToken();
let scopes = null; // null = header absent (fine-grained token or GitHub App)
let rateRemaining = Infinity;

// allowPartial: return { data, errors } instead of failing on per-field errors
// (e.g. an org repo blocked by SAML SSO), so we can keep what is accessible.
async function gql(query, variables = {}, { allowPartial = false } = {}) {
  let res;
  try {
    res = await fetch(API, {
      method: "POST",
      headers: {
        Authorization: `bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "github-wrapped-local",
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch (err) {
    fail(`Could not reach the GitHub API (${err.cause?.code ?? err.message}). Check your connection.`);
  }

  const scopeHeader = res.headers.get("x-oauth-scopes");
  if (scopeHeader !== null) scopes = scopeHeader.split(",").map((s) => s.trim()).filter(Boolean);

  const remaining = res.headers.get("x-ratelimit-remaining");
  if (remaining !== null) rateRemaining = Number(remaining);
  const reset = res.headers.get("x-ratelimit-reset");
  const resetAt = reset ? new Date(Number(reset) * 1000).toLocaleTimeString() : "later";

  if (res.status === 401) {
    fail(`GitHub rejected the token from ${source} (401). It is invalid, expired or revoked. Create a new one and try again.`);
  }
  if (res.status === 429 || (res.status === 403 && remaining === "0")) {
    fail(`GitHub rate limit reached. Try again after ${resetAt}.`);
  }
  const retryAfter = res.headers.get("retry-after");
  if (res.status === 403 && retryAfter) {
    fail(`GitHub secondary rate limit reached. Wait ${retryAfter} seconds and try again.`);
  }
  if (res.status === 403) {
    fail(`GitHub refused the request (403). The token from ${source} probably lacks permissions (needed: read:user, repo).`);
  }

  let json;
  try {
    json = await res.json();
  } catch {
    fail(`Unexpected response from GitHub (HTTP ${res.status}).`);
  }
  if (!res.ok) fail(`GitHub API error (HTTP ${res.status}): ${json?.message ?? "unknown error"}`);

  if (json.errors?.length) {
    const types = json.errors.map((e) => e.type);
    if (types.includes("RATE_LIMITED")) fail(`GitHub rate limit reached. Try again after ${resetAt}.`);
    if (types.includes("INSUFFICIENT_SCOPES")) {
      fail(`The token from ${source} is missing scopes. Needed: read:user and repo (repo is for private data).`);
    }
    if (allowPartial && json.data) return { data: json.data, errors: json.errors };
    fail(`GitHub API error: ${json.errors.map((e) => e.message).join("; ")}`);
  }
  return allowPartial ? { data: json.data, errors: [] } : json.data;
}

// ---------- Queries ----------

const CONTRIB_QUERY = `
query($from: DateTime!, $to: DateTime!) {
  viewer {
    id login name avatarUrl url
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      totalIssueContributions
      totalRepositoryContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
      commitContributionsByRepository(maxRepositories: 100) {
        repository { name nameWithOwner isPrivate owner { login } primaryLanguage { name color } }
        contributions { totalCount }
      }
    }
  }
}`;

const REPOS_QUERY = `
query($after: String) {
  viewer {
    repositories(first: 100, after: $after, ownerAffiliations: OWNER, orderBy: { field: CREATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id name isPrivate isFork createdAt stargazerCount
        stargazers(first: 100, orderBy: { field: STARRED_AT, direction: DESC }) {
          pageInfo { hasNextPage endCursor }
          edges { starredAt node { login } }
        }
      }
    }
  }
}`;

const STARS_QUERY = `
query($id: ID!, $after: String) {
  node(id: $id) {
    ... on Repository {
      stargazers(first: 100, after: $after, orderBy: { field: STARRED_AT, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        edges { starredAt node { login } }
      }
    }
  }
}`;

// ---------- Contributions (profile) ----------

const cdata = await gql(CONTRIB_QUERY, { from: yearStart.toISOString(), to: rangeEnd.toISOString() });
const viewer = cdata.viewer;
const cc = viewer.contributionsCollection;
const LOGIN = viewer.login;

const hasRepoScope = scopes === null ? null : scopes.includes("repo");

// Calendar: every contribution type. Private work only shows up here when the user enabled
// "Include private contributions on my profile", otherwise it is missing or anonymous.
const lastDay = rangeEnd.toISOString().slice(0, 10);
const calendar = new Map(
  cc.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .filter((d) => d.date >= `${YEAR}-01-01` && d.date <= lastDay)
    .map((d) => [d.date, d.contributionCount]),
);

// Commits per repo as the profile reports them (max 100 repos)
const profileRepos = cc.commitContributionsByRepository;
const profileCapped = profileRepos.length >= 100;
const repoMap = new Map(); // nameWithOwner -> merged entry
for (const { repository: r, contributions } of profileRepos) {
  repoMap.set(r.nameWithOwner, {
    name: r.owner.login === LOGIN ? r.name : r.nameWithOwner,
    isPrivate: r.isPrivate,
    language: r.primaryLanguage?.name ?? null,
    color: r.primaryLanguage?.color ?? null,
    profile: contributions.totalCount,
    history: 0,
  });
}

// ---------- Commit history fallback ----------
// The profile hides private commits unless the user opted in on their profile, and caps
// the per-repo list at 100. So we also read the real commit history (default branch,
// authored by the viewer) of every repo the token can access: owned, collaborator, org.

const ACCESSIBLE_REPOS_QUERY = `
query($after: String) {
  viewer {
    repositories(first: 100, after: $after, ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) {
      pageInfo { hasNextPage endCursor }
      nodes {
        nameWithOwner name owner { login } isPrivate isFork isEmpty pushedAt
        primaryLanguage { name color }
      }
    }
  }
}`;

const HISTORY_FIELDS = `
  defaultBranchRef { target { ... on Commit {
    history(author: { id: $id }, since: $since, until: $until, first: 100, after: $after) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes { committedDate }
    }
  } } }`;

const histDays = new Map(); // date -> commits found in history
const fallback = {
  ran: false,
  reposScanned: 0,
  reposWithCommits: 0,
  privateReposWithCommits: 0,
  commitsFound: 0,
  commitsAdded: 0,
  ssoBlocked: 0,
  stoppedByRateLimit: false,
};
const isSso = (e) => /SAML|SSO/i.test(e.message ?? "");

if (hasRepoScope !== false) {
  fallback.ran = true;
  const accessible = [];
  let after = null;
  do {
    const { data, errors } = await gql(ACCESSIBLE_REPOS_QUERY, { after }, { allowPartial: true });
    fallback.ssoBlocked += errors.filter(isSso).length;
    const page = data?.viewer?.repositories;
    if (!page) break;
    accessible.push(...page.nodes.filter(Boolean));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);

  // Only repos pushed during or after the year can hold commits from that year.
  // Forks are skipped: their history mixes in upstream commits.
  const candidates = accessible.filter((r) => !r.isFork && !r.isEmpty && r.pushedAt && new Date(r.pushedAt) >= yearStart);
  fallback.reposScanned = candidates.length;

  const vars = { id: viewer.id, since: yearStart.toISOString(), until: rangeEnd.toISOString() };
  const results = new Map(); // nameWithOwner -> { total, dates[] }
  const pending = []; // { repo, cursor }

  const BATCH = 10;
  for (let i = 0; i < candidates.length; i += BATCH) {
    if (rateRemaining < 150) {
      fallback.stoppedByRateLimit = true;
      break;
    }
    const batch = candidates.slice(i, i + BATCH);
    const fields = batch
      .map((r, j) => `r${j}: repository(owner: ${JSON.stringify(r.owner.login)}, name: ${JSON.stringify(r.name)}) {${HISTORY_FIELDS}}`)
      .join("\n");
    const q = `query($id: ID!, $since: GitTimestamp!, $until: GitTimestamp!, $after: String) {\n${fields}\n}`;
    const { data, errors } = await gql(q, { ...vars, after: null }, { allowPartial: true });
    fallback.ssoBlocked += errors.filter(isSso).length;
    batch.forEach((r, j) => {
      const h = data?.[`r${j}`]?.defaultBranchRef?.target?.history;
      if (!h || h.totalCount === 0) return;
      results.set(r.nameWithOwner, { repo: r, total: h.totalCount, dates: h.nodes.map((n) => n.committedDate) });
      if (h.pageInfo.hasNextPage) pending.push({ repo: r, cursor: h.pageInfo.endCursor });
    });
  }

  // Remaining pages for busy repos, one repo at a time
  for (const p of pending) {
    let cursor = p.cursor;
    while (cursor) {
      if (rateRemaining < 150) {
        fallback.stoppedByRateLimit = true;
        break;
      }
      const q = `query($id: ID!, $since: GitTimestamp!, $until: GitTimestamp!, $after: String) {
  r0: repository(owner: ${JSON.stringify(p.repo.owner.login)}, name: ${JSON.stringify(p.repo.name)}) {${HISTORY_FIELDS}}
}`;
      const { data } = await gql(q, { ...vars, after: cursor }, { allowPartial: true });
      const h = data?.r0?.defaultBranchRef?.target?.history;
      if (!h) break;
      results.get(p.repo.nameWithOwner).dates.push(...h.nodes.map((n) => n.committedDate));
      cursor = h.pageInfo.hasNextPage ? h.pageInfo.endCursor : null;
    }
  }

  for (const [key, { repo: r, total, dates }] of results) {
    fallback.commitsFound += total;
    fallback.reposWithCommits += 1;
    if (r.isPrivate) fallback.privateReposWithCommits += 1;
    for (const iso of dates) {
      const day = iso.slice(0, 10);
      if (day >= `${YEAR}-01-01` && day <= lastDay) histDays.set(day, (histDays.get(day) ?? 0) + 1);
    }
    const entry = repoMap.get(key);
    if (entry) {
      entry.history = total;
      // If the profile list is capped, a repo missing from it may already be in the profile total.
    } else {
      repoMap.set(key, {
        name: r.owner.login === LOGIN ? r.name : r.nameWithOwner,
        isPrivate: r.isPrivate,
        language: r.primaryLanguage?.name ?? null,
        color: r.primaryLanguage?.color ?? null,
        profile: 0,
        history: total,
        unlisted: true,
      });
    }
  }
}

// ---------- Merge ----------

// Per repo: the higher of the two counts, so nothing is counted twice.
for (const e of repoMap.values()) {
  e.commits = Math.max(e.profile, e.history);
  // Commits the profile did not report. For repos missing from a capped profile list we
  // can't tell, so they are not added to the total (they may already be in it).
  e.added = e.unlisted && profileCapped ? 0 : Math.max(0, e.history - e.profile);
}
fallback.commitsAdded = [...repoMap.values()].reduce((s, e) => s + e.added, 0);
const totalCommits = cc.totalCommitContributions + fallback.commitsAdded;

const repoCommits = [...repoMap.values()]
  .filter((r) => r.commits > 0)
  .sort((a, b) => b.commits - a.commits)
  .map(({ name, isPrivate, language, color, commits }) => ({ name, isPrivate, language, color, commits }));

// Per day: the higher of the calendar count and the commits found in history.
const allDays = new Set([...calendar.keys(), ...histDays.keys()]);
const days = [...allDays]
  .sort()
  .map((date) => ({ date, count: Math.max(calendar.get(date) ?? 0, histDays.get(date) ?? 0) }));
const totalContributions = Math.max(
  cc.contributionCalendar.totalContributions,
  days.reduce((s, d) => s + d.count, 0),
);

const byMonth = Array.from({ length: 12 }, () => 0);
for (const d of days) byMonth[Number(d.date.slice(5, 7)) - 1] += d.count;
const monthsElapsed = rangeEnd.getUTCMonth() + 1;

let busiestMonth = null;
for (let i = 0; i < monthsElapsed; i++) {
  if (byMonth[i] > 0 && (!busiestMonth || byMonth[i] > busiestMonth.count)) busiestMonth = { index: i, count: byMonth[i] };
}

let busiestDay = null;
for (const d of days) {
  if (d.count > 0 && (!busiestDay || d.count > busiestDay.count)) busiestDay = { date: d.date, count: d.count };
}

// Longest run of consecutive days with at least one contribution
let longest = { length: 0, start: null, end: null };
let cur = null;
let prevTime = null;
for (const d of days) {
  if (d.count === 0) {
    cur = null;
    continue;
  }
  const t = Date.parse(`${d.date}T00:00:00Z`);
  cur = cur && t - prevTime === 86400000 ? { ...cur, length: cur.length + 1, end: d.date } : { length: 1, start: d.date, end: d.date };
  prevTime = t;
  if (cur.length > longest.length) longest = cur;
}

const activeDays = days.filter((d) => d.count > 0).length;

// Languages: each commit counts for its repo's primary language
const langMap = new Map();
for (const r of repoCommits) {
  const key = r.language ?? "Autre";
  const e = langMap.get(key) ?? { name: key, color: r.color ?? "#888888", commits: 0, repos: 0 };
  e.commits += r.commits;
  e.repos += 1;
  langMap.set(key, e);
}
const languages = [...langMap.values()].sort((a, b) => b.commits - a.commits);

// ---------- Repos, new repos, stars ----------

const repos = [];
let after = null;
do {
  const data = await gql(REPOS_QUERY, { after });
  const page = data.viewer.repositories;
  repos.push(...page.nodes);
  after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
} while (after);

const newRepos = repos
  .filter((r) => inYear(r.createdAt))
  .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  .map((r) => ({ name: r.name, createdAt: r.createdAt, isFork: r.isFork, isPrivate: r.isPrivate }));

// Stars received during the year, by starredAt date, excluding self-stars.
// Stargazers are sorted newest first, so we stop paging once we pass the start of the year.
let starsThisYear = 0;
const starsByRepo = [];
for (const r of repos) {
  if (r.stargazerCount === 0) continue;
  let conn = r.stargazers;
  let n = 0;
  for (;;) {
    const edges = conn.edges;
    n += edges.filter((e) => inYear(e.starredAt) && e.node?.login !== LOGIN).length;
    const oldest = edges.at(-1);
    if (!conn.pageInfo.hasNextPage || !oldest || new Date(oldest.starredAt) < yearStart) break;
    const data = await gql(STARS_QUERY, { id: r.id, after: conn.pageInfo.endCursor });
    conn = data.node.stargazers;
  }
  if (n > 0) {
    starsThisYear += n;
    starsByRepo.push({ name: r.name, isPrivate: r.isPrivate, stars: n });
  }
}
starsByRepo.sort((a, b) => b.stars - a.stars);

// ---------- Output ----------

const out = {
  demo: false,
  generatedAt: now.toISOString(),
  year: YEAR,
  partial,
  range: { from: yearStart.toISOString(), to: rangeEnd.toISOString() },
  user: { login: LOGIN, name: viewer.name || null, url: viewer.url, avatarUrl: viewer.avatarUrl },
  access: {
    privateRepos: hasRepoScope,
    historyFallback: {
      ran: fallback.ran,
      reposScanned: fallback.reposScanned,
      reposWithCommits: fallback.reposWithCommits,
      privateReposWithCommits: fallback.privateReposWithCommits,
      commitsAdded: fallback.commitsAdded,
      ssoBlocked: fallback.ssoBlocked,
      incomplete: fallback.stoppedByRateLimit,
    },
  },
  contributions: {
    total: totalContributions,
    commits: totalCommits,
    privateCommits: repoCommits.filter((r) => r.isPrivate).reduce((s, r) => s + r.commits, 0),
    pullRequests: cc.totalPullRequestContributions,
    reviews: cc.totalPullRequestReviewContributions,
    issues: cc.totalIssueContributions,
    reposCreated: cc.totalRepositoryContributions,
    restricted: cc.restrictedContributionsCount,
    activeDays,
    byMonth,
    busiestMonth,
    busiestDay,
    longestStreak: longest,
  },
  reposTouched: repoCommits.length,
  topRepos: repoCommits.slice(0, 5),
  languages,
  stars: { thisYear: starsThisYear, byRepo: starsByRepo.slice(0, 5) },
  newRepos,
};

mkdirSync(new URL("../src/data/", import.meta.url), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");

if (hasRepoScope === false) {
  console.warn(
    "Warning: the token has no `repo` scope, so private repositories are not included.\n" +
      "  Add the `repo` scope (classic token) or run `gh auth refresh -s repo` to include them.",
  );
} else if (hasRepoScope === null) {
  console.warn(
    "Note: could not read the token scopes (fine-grained token?). Private data is included only for\n" +
      "  the repositories the token can read.",
  );
}
if (fallback.ran) {
  console.log(
    `Commit history: scanned ${fallback.reposScanned} repos, found commits in ${fallback.reposWithCommits} ` +
      `(${fallback.privateReposWithCommits} private), added ${fallback.commitsAdded} commits the profile did not report.`,
  );
}
if (fallback.ssoBlocked > 0) {
  console.warn(
    `Note: ${fallback.ssoBlocked} organization resources are protected by SAML SSO and were skipped.\n` +
      "  Authorize your token for those organizations (GitHub → Settings → Tokens → Configure SSO) to include them.",
  );
}
if (fallback.stoppedByRateLimit) {
  console.warn("Warning: stopped reading commit history early to stay under the GitHub rate limit. Some commits are missing.");
}
if (cc.restrictedContributionsCount > 0 && fallback.commitsAdded === 0) {
  console.warn(
    `Note: ${cc.restrictedContributionsCount} contributions are private and not detailed by GitHub for this token ` +
      "(counted in the calendar, not per repo).",
  );
}
console.log(`Wrapped ${YEAR} ready for ${LOGIN} (token from ${source}). Data written to src/data/wrapped.json.`);
