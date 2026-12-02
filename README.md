# github-wrapped

Your GitHub year as full-screen, animated slides, Wrapped style. Everything runs on your machine: a Node script reads your stats from the GitHub API with your token, writes them to a local JSON file, and a Vite page shows them. The slides are in French.

## Requirements

- Node.js 20.12 or newer
- A GitHub token, either:
  - a **classic personal access token** with the `read:user` and `repo` scopes, or
  - the [GitHub CLI](https://cli.github.com/) logged in (`gh auth login`). It is picked up automatically when `GITHUB_TOKEN` is not set.

## Quick start

```sh
npm install
cp .env.example .env   # then paste your token into GITHUB_TOKEN
npm run wrapped
```

`npm run wrapped` fetches your data, starts a local server on http://127.0.0.1:5173 and opens it in your browser.

Already logged in with `gh`? Skip the `.env` step: `npm install && npm run wrapped`.

## Creating a token

1. Go to GitHub → Settings → Developer settings → Personal access tokens → **Tokens (classic)** → Generate new token.
2. Select the scopes:
   - `read:user`: your profile (login, name, avatar)
   - `repo`: your private repositories and private contributions. Without it you only get public data.
3. Copy the token into `.env`:

   ```sh
   GITHUB_TOKEN=ghp_xxx
   ```

With the GitHub CLI instead: `gh auth login`, and `gh auth refresh -s repo` if your login does not have the `repo` scope yet.

Fine-grained tokens work too, but only cover the repositories you grant them (read access to metadata and contents). The script can't check their permissions, so it prints a note instead.

## Choosing the year

The default is the current year, up to today. For another year:

```sh
WRAPPED_YEAR=2025 npm run wrapped
```

You can also set `WRAPPED_YEAR` in `.env`.

## What is shown

All numbers come from the GitHub GraphQL API for the authenticated user (`viewer`). A slide is skipped when there is no data for it.

| Slide | Source |
| --- | --- |
| Commits | Profile contributions, completed with your real commit history (see below), plus pull requests, reviews and issues |
| Busiest month and day, active days, longest streak | Contribution calendar merged with the days of your commits found in history (for each day, the higher of the two counts) |
| Top languages | Commits per repository, each counted for the repository's primary language |
| Most active repo | Commits per repository, profile and history merged |
| New repos | Repositories you own created during the year, forks included |
| Stars received | Stars on your repositories starred during the year (by `starredAt`), excluding your own |

### Private stats are included by default

GitHub's contribution data (`contributionsCollection`) only details private work when you enable **"Include private contributions on my profile"**. Without it, private commits are just an anonymous count, and the per-repo list stops at 100 repositories.

You don't need to change that setting. When the token has the `repo` scope, the script also reads the commit history of every repository the token can access (owned, collaborator and organization repos, public and private). It counts the commits you authored during the year on each default branch and merges them into the stats:

- per repo, it keeps the higher of the profile count and the history count, so nothing is counted twice;
- per day, it keeps the higher of the calendar count and the commits found that day, so active days and streaks include private work;
- the total adds the commits the profile did not report.

The script prints how many repositories it scanned and how many commits it added.

### Limits

- **Default branch only.** Commits that only live on other branches are not counted, same as GitHub's own rule.
- **Forks are skipped** in the history scan, because their history also contains upstream commits.
- **Commit dates** are bucketed by their UTC commit date, which can shift a commit by a day compared to your profile calendar.
- **Commit emails.** Only commits whose author email is linked to your GitHub account are found.
- **SAML SSO organizations.** If an organization enforces SSO and the token is not authorized for it, its repositories are skipped and the script tells you. Authorize the token (GitHub → Settings → Tokens → Configure SSO) to include them.
- **Fine-grained tokens** only see the repositories they were granted.
- **Rate limit.** The history scan uses batched GraphQL queries. If the rate limit gets low, it stops early, keeps what it has and prints a warning.
- Private contributions other than commits (pull requests, issues, reviews in private repos) are only included when GitHub reports them on your profile.

### What stays private

- Private repository names can appear on the slides. They stay on your machine.
- The **Share** button never includes a private repository name.

## Your token and data stay local

- The token is read only by `scripts/fetch-data.mjs` in Node. It is never written to a file, bundled into the page or sent to the browser.
- The page makes no API calls. It only reads `src/data/wrapped.json`.
- `.env` and `src/data/wrapped.json` are gitignored. Don't commit them, and don't deploy a build made with your data if it includes private stats.

## Errors

The script stops with a clear message when:

- no token is found (no `GITHUB_TOKEN` and no logged-in `gh`)
- the token is invalid or expired (401)
- the token lacks permissions (403 or missing scopes)
- you hit the GitHub rate limit (it tells you when it resets)

If the `repo` scope is missing, it still runs with public data and prints a warning.

## Other commands

```sh
npm run fetch-data   # only refresh src/data/wrapped.json
npm run dev          # start the page without fetching
npm run build        # build to dist/
npm run preview      # serve the build
```

Without `src/data/wrapped.json`, the page uses `src/data/example.json`, which holds made-up demo data and says so on screen. That's what lets `npm run build` work on a fresh clone.
