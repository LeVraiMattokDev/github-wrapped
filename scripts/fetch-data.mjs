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

async function gql(query, variables = {}) {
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
    fail(`GitHub API error: ${json.errors.map((e) => e.message).join("; ")}`);
  }
  return json.data;
}

// ---------- Queries ----------

const CONTRIB_QUERY = `
query($from: DateTime!, $to: DateTime!) {
  viewer {
    login name avatarUrl url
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

// ---------- Contributions ----------

const cdata = await gql(CONTRIB_QUERY, { from: yearStart.toISOString(), to: rangeEnd.toISOString() });
const viewer = cdata.viewer;
const cc = viewer.contributionsCollection;
const LOGIN = viewer.login;

const hasRepoScope = scopes === null ? null : scopes.includes("repo");

// Calendar: every contribution type, private included when the token can see it.
const lastDay = rangeEnd.toISOString().slice(0, 10);
const days = cc.contributionCalendar.weeks
  .flatMap((w) => w.contributionDays)
  .filter((d) => d.date >= `${YEAR}-01-01` && d.date <= lastDay)
  .sort((a, b) => a.date.localeCompare(b.date));

const byMonth = Array.from({ length: 12 }, () => 0);
for (const d of days) byMonth[Number(d.date.slice(5, 7)) - 1] += d.contributionCount;
const monthsElapsed = rangeEnd.getUTCMonth() + 1;

let busiestMonth = null;
for (let i = 0; i < monthsElapsed; i++) {
  if (byMonth[i] > 0 && (!busiestMonth || byMonth[i] > busiestMonth.count)) busiestMonth = { index: i, count: byMonth[i] };
}

let busiestDay = null;
for (const d of days) {
  if (d.contributionCount > 0 && (!busiestDay || d.contributionCount > busiestDay.count)) {
    busiestDay = { date: d.date, count: d.contributionCount };
  }
}

// Longest run of consecutive calendar days with at least one contribution
let longest = { length: 0, start: null, end: null };
let cur = null;
for (const d of days) {
  if (d.contributionCount > 0) {
    cur = cur ? { ...cur, length: cur.length + 1, end: d.date } : { length: 1, start: d.date, end: d.date };
    if (cur.length > longest.length) longest = cur;
  } else {
    cur = null;
  }
}

const activeDays = days.filter((d) => d.contributionCount > 0).length;

// Commits per repo (up to 100 repos, GitHub's limit)
const repoCommits = cc.commitContributionsByRepository
  .map(({ repository: r, contributions }) => ({
    name: r.owner.login === LOGIN ? r.name : r.nameWithOwner,
    isPrivate: r.isPrivate,
    language: r.primaryLanguage?.name ?? null,
    color: r.primaryLanguage?.color ?? null,
    commits: contributions.totalCount,
  }))
  .filter((r) => r.commits > 0)
  .sort((a, b) => b.commits - a.commits);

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
  access: { privateRepos: hasRepoScope },
  contributions: {
    total: cc.contributionCalendar.totalContributions,
    commits: cc.totalCommitContributions,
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
if (cc.restrictedContributionsCount > 0) {
  console.warn(
    `Note: ${cc.restrictedContributionsCount} contributions are private and not detailed by GitHub for this token ` +
      "(counted in the calendar, not per repo).",
  );
}
console.log(`Wrapped ${YEAR} ready for ${LOGIN} (token from ${source}). Data written to src/data/wrapped.json.`);
