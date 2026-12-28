# Developer Tooling

Project-specific reference for the quality tooling installed during Phase 2 of the platform-hardening initiative. Covers what runs when, how to run things manually, where the configuration lives, and how to resolve the most common failure modes.

> This is a reference, not a tutorial. If you need to learn what Prettier or ESLint _are_, read their upstream docs. This document describes how **this specific project** uses them.

---

## Quick reference

| Need                                   | Command                                                                      |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| Start the dev server                   | `npm run dev`                                                                |
| Run unit and integration tests (once)  | `npm run test:run`                                                           |
| Run unit and integration tests (watch) | `npm run test`                                                               |
| Run tests with coverage                | `npm run test:coverage`                                                      |
| Run the docs guards (link/anchor integrity + variables parity + design-sync name/ROOTS parity + published tool counts + generated-bundle freshness + i18n catalog parity/staleness) | `npm run test:docs` |
| Stamp translation catalogs against the current English (after review) / check for stale ones | `npm run i18n:stamp [locale] [ns]` / `npm run i18n:check` (see [LOCALIZATION.md](LOCALIZATION.md)) |
| Rewrite the English `regulatory-map-data` mirror after editing a regulation file (then retranslate and stamp) / check it | `npm run i18n:sync-regulatory-map` / `npm run i18n:sync-regulatory-map -- --check` (see [LOCALIZATION.md § Tool scripts](LOCALIZATION.md)) |
| Check the committed mcp-server bundles match their sources | `node mcp-server/scripts/generate-regulations-index.mjs --check` (renders in memory, writes nothing; drop `--check` to regenerate) |
| Arm the Claude review gates (once/machine) | `npm run setup:claude-hooks` (see § Claude Code review gates)            |
| Seed / clear the local stdio MCP radar snapshot | `npm run radar:seed` / `npm run radar:unseed` (mock data — see [RADAR.md § Working Offline](../hub/RADAR.md)) |
| Serve a fake `/radar/snapshot` for the **website** | `npm run radar:stub` (the stdio seed above is a different consumer — the site never reads it; needed for the content-dependent radar E2E) |
| Re-render the OAuth consent-page still for `/hub/mcp/get-started/` | `npm run media:consent-still` (esbuild + Playwright chromium + ffmpeg; write-once, see [MCP_ONBOARDING.md § Media catalog](../hub/MCP_ONBOARDING.md#media-catalog)) |
| Re-render the PWA install icons (and install screenshots) from their sources | `npm run media:pwa-assets` (`-- --screenshots` needs a dev server; Playwright chromium; icons are checked against the maskable safe zone, screenshots are write-once — see [STYLES_GUIDE.md § Browser chrome](../styles/STYLES_GUIDE.md#browser-chrome-theme-color)) |
| Run E2E tests                          | `npm run test:e2e` runs chromium, firefox and webkit; `npm run test:e2e -- --project=chromium` matches the required CI job |
| Run accessibility scan (axe-core)      | `npm run test:a11y`                                                          |
| Type-check the website workspace       | `npx astro check` (root tsconfig `exclude`s `mcp-server`)                    |
| Type-check the **mcp-server** workspace | `npm -w @gst/mcp-server run typecheck` (`astro check` does NOT cover it — see below) |
| Lint all JS/TS/Astro                   | `npm run lint`                                                               |
| Lint and auto-fix                      | `npm run lint:fix`                                                           |
| Lint CSS and Astro scoped styles       | `npm run lint:css` (hardcoded colors, on-scale spacing literals **and any font-size that is not a token** are an **error** — see § stylelint configuration notes) |
| Format all files                       | `npm run format`                                                             |
| Check formatting without writing       | `npm run format:check`                                                       |
| Build for production                   | `npm run build`                                                              |
| Preview the production build           | `npm run preview`                                                            |
| Run the MCP server locally (stdio)     | `cd mcp-server && npm run build` then point Claude Desktop at `dist/index.js` (see `mcp-server/README.md`) |
| Run the MCP server as a Worker locally | `cd mcp-server && npm run dev:worker` (= `wrangler dev --env staging`)        |
| Test the Worker locally (programmatic) | `cd mcp-server && npx vitest run tests/integration/worker-roundtrip.test.ts` (boots Worker via `unstable_dev`) |
| Validate Worker bundle without deploy  | `cd mcp-server && npx wrangler deploy --dry-run --env staging`                |
| Deploy MCP Worker                      | CI only — staging deploys after a green MCP test run on a push, production on a `master` merge with `mcp-production` approval, rollback via `rollback-mcp.yml`. Never deploy by hand; see [DEPLOY.md](../../../mcp-server/src/docs/operations/DEPLOY.md) |
| Provision an MCP client credential     | `cd mcp-server && npm run provision:client -- --name "<client>" --tier paid [--dry-run]` (admin key via `MCP_ADMIN_KEY` env var — never a flag; runbook: [PILOT_ONBOARDING.md](../../../mcp-server/src/docs/operations/PILOT_ONBOARDING.md)) |
| Reset a self-serve trial               | `cd mcp-server && npm run trial:reset -- --list` then `-- --client <clientId> --yes` (revokes the record AND frees its one-per-network identity lease; same `MCP_ADMIN_KEY` env var; runbook: [AUTH.md § Self-serve trial mint](../../../mcp-server/src/docs/operations/AUTH.md))                    |
| Migrate client records to the explicit radar scope (ADR-0041) | `cd mcp-server && npm run radar:migrate-scope` (dry run by default; `-- --apply` patches; same `MCP_ADMIN_KEY` env var — never a flag; runbook: [DEPLOY.md § C](../../../mcp-server/src/docs/operations/DEPLOY.md)) |
| Purge leaked audit seqof keys (ADR-0014) | `cd mcp-server && npm run purge:audit-seqof [-- --execute]` (dry-run by default; creds via `UPSTASH_MCP_REST_URL`/`UPSTASH_MCP_REST_TOKEN` env vars — never flags; runbook: [AUDIT_LOG.md § Deactivation](../../../mcp-server/src/docs/operations/AUDIT_LOG.md)) |

**Authoritative local validation sequence** (what CI runs, in the same order):

```bash
npx astro check      # type errors (website workspace)
npm run lint         # ESLint (JS/TS/Astro)
npm run lint:css     # stylelint (CSS)
npm run test:run     # Vitest unit + integration
```

If all four pass locally, CI will almost certainly pass too — **for website-only changes**.

> **If your change touches `mcp-server/`, these four are not sufficient.** `astro check` type-checks the root program, which does not pull in mcp-server's sources or tests, and Vitest transpiles without type-checking — so a type error in `mcp-server/` passes all four while failing CI. `.github/workflows/test-mcp-server.yml` runs `typecheck` and then `build` (= `tsc --noEmit && node build.mjs`); a red run there also suppresses the staging-deploy chain, which gates on `workflow_run.conclusion == 'success'`. Add:
>
> ```bash
> npm -w @gst/mcp-server run typecheck   # tsc --noEmit over mcp-server (src + tests)
> npm run test:mcp                       # Vitest, mcp-server workspace
> npm run test:docs                      # docs guards: link/anchor integrity + VARIABLES_REFERENCE parity + design-sync parity + published tool counts + generated-bundle freshness + i18n catalog parity (required check)
> ```
>
> Discovered the hard way in BL-090: a two-argument call to a one-argument constructor sat green through `astro check`, `lint`, `test:run`, `test:mcp` (1917 passing) and `test:docs`, and would have failed CI.

---

## What runs automatically

### On every `git commit`

The [husky](https://typicode.github.io/husky) pre-commit hook ([.husky/pre-commit](../../../.husky/pre-commit)) runs [lint-staged](https://github.com/lint-staged/lint-staged), which applies the configured commands **only to the files you staged** (not your whole codebase). This keeps the hook fast — typically under 2 seconds.

The flow:

```
git commit -m "..."
  │
  ├─▶ .husky/pre-commit runs: npx lint-staged
  │
  ├─▶ lint-staged reads staged files and matches them against
  │    the globs in package.json's "lint-staged" config
  │
  ├─▶ For *.{ts,tsx,mjs,cjs,js}:
  │     1. eslint --fix   (auto-fix lint violations)
  │     2. prettier --write (reformat)
  │
  ├─▶ For *.astro:
  │     1. eslint --fix    (JS/TS in frontmatter + script tags)
  │     2. stylelint --fix (scoped <style> blocks)
  │     3. prettier --write
  │
  ├─▶ For *.css:
  │     1. stylelint --fix
  │     2. prettier --write
  │
  ├─▶ For *.{json,md,yaml,yml}:
  │     1. prettier --write
  │
  ├─▶ If any command fails (e.g., ESLint finds a non-fixable error),
  │    the commit is ABORTED and lint-staged restores the original
  │    state from a stash
  │
  ├─▶ If all commands succeed, lint-staged re-stages the cleaned
  │    files so the commit captures the fixed version
  │
  └─▶ Git proceeds with the commit
```

**Important**: the hook runs **before** the commit is recorded. A file you staged with double-quotes and 4-space indent may end up in the commit with single-quotes and 2-space indent — that's Prettier doing its job between the stash and the record. If you see your commit look different than your working tree expected, that's why.

### On every push to `master`, `feat/**`, `fix/**`, `feature/**`, `dependabot/**`, `docs/**`, `chore/**` and PRs to `master`

> **`test-mcp-server.yml` fires on a `paths` allowlist — keep it covering the website modules the Worker bundles.** Unlike `test.yml` (no trigger-level `paths` filter; it decides via the in-workflow `dorny/paths-filter` gate), this workflow's push and pull_request triggers both filter on paths. A PR touching only an uncovered file runs **no MCP tests at all** — and a workflow that never fires reports nothing, so the gap is silent. It is not a required branch-protection check (see the workflow's own header note), but its green run **does** gate the staging-deploy chain (`deploy-mcp-staging.yml` keys on `workflow_run.conclusion == 'success'` **plus** `event == 'push'` and a same-repository check — BL-111 defect 2; a fork `pull_request` run must never reach a secret-bearing deploy), so a silent skip stalls deploys rather than failing loudly.
>
> **BL-109 replaced the hand-maintained enumeration with directory globs** (`src/utils/**`, `src/schemas/**`, `src/data/common/**`, …) because the list had drifted twice: `src/utils/radar-url.ts` had been missing since it was introduced, and BL-109 was about to add three more entries one at a time while leaving ~10 others (the ICG / TechPar / tech-debt engines, the URL encoders, the stage adapters, the wizard config) equally unlisted. If you add a **new top-level directory** under `src/` that the Worker imports at runtime, add a glob for it. You no longer have to notice this yourself: [`workflow-paths-parity.test.ts`](../../../tests/integration/workflow-paths-parity.test.ts) walks the Worker's import graph (following website modules' own imports transitively, type-only imports included) and fails if any file it reaches matches no glob in `test-mcp-server.yml` or `deploy-mcp-production.yml`. It caught `src/data/techpar/**` (via `techpar-engine.ts`) and `src/types/**` (via `filterLogic.ts`) on its first run. Codegen inputs (`src/data/regulatory-map/**`, `src/data/library/**`) are deliberately not listed — they feed tracked generated files under `mcp-server/`, and the `test:docs` bundle-freshness guard forces a regenerate that touches `mcp-server/**`.

> **Why `dependabot/**` is in the push list.** The push-validated CI workflows (`test.yml`, `npm-audit.yml`, `test-mcp-server.yml`; only `test.yml` supplies required checks) use `pull_request: types: [opened, reopened]` — deliberately **not** `synchronize` — and rely on the `push` trigger to validate each new commit on a PR branch. Dependabot **rebases/recreates** force-push to a `dependabot/**` branch, which arrives as a `synchronize` event (ignored) on a branch that was historically absent from the push list. The result: a rebased Dependabot PR kept its stale/absent required checks and was **permanently BLOCKED** — and `@dependabot rebase` could never fix it (the rebase is the very event that doesn't trigger CI). Adding `dependabot/**` to the **push** branch list of those three CI workflows gives Dependabot branches the same per-commit validation as `feat/**`/`fix/**`, without re-introducing the duplicate-run problem `synchronize` would cause. The **deploy** workflows (`deploy-mcp-staging.yml`, `deploy-mcp-production.yml`) intentionally **omit** `dependabot/**` so dependency bumps are validated but never auto-deployed. If a Dependabot PR is stuck BLOCKED on a commit that predates this fix, close+reopen it (fires `reopened`) to re-run the required suite.
>
> **Why `docs/**` and `chore/**` are in the push list (added 2026-07-15).** Same mechanism through a different door: GitHub's **"Update branch"** button pushes a merge commit to the PR branch, which arrives as `synchronize` (ignored). On a branch family absent from the push list, the updated head gets **zero check runs**, and because the master ruleset sets `strict_required_status_checks_policy: true` (branch must be up to date AND checks must pass on the current head), the PR stalls **BLOCKED** with checks stuck "expected" — observed on PR #316 (a `docs/**` branch updated after PR #315 merged). The remedy for an already-stuck PR is the same close+reopen; the fix is push-trigger parity for every branch-naming family actually used in the repo. If you introduce a new branch prefix, add it to all three CI workflows' push lists (and NOT to the deploy workflows) or its PRs will hit this trap.

> **Merge-commits-only is enforced at the repository level (set 2026-09-21).** `allow_squash_merge` and `allow_rebase_merge` are **false**; only `allow_merge_commit` is true. [`.claude/CLAUDE.md`](../../../.claude/CLAUDE.md) § Git Workflow has always said "Merge commits, never squash", but nothing enforced it and the squash button stayed available. **What a squash costs**: it collapses a branch's commits into one new commit with a different SHA, so any branch still holding the originals is no longer an ancestor of `master`. Git then sees the same content arriving twice and reports **conflicts that have no real disagreement in them** — reconciling them means merging changes against identical copies of themselves. Observed on PR #504, which conflicted against `master` purely because PR #503 had squash-merged the same branch as `9a0dac30`; the remedy was to cut a fresh branch from `origin/master` and cherry-pick the one genuinely-missing commit, opened as PR #505 — not to resolve the conflicts. If a future PR conflicts and the diff looks like content already on `master`, check for a squash before resolving anything.

The GitHub Actions workflow [.github/workflows/test.yml](../../../.github/workflows/test.yml) runs a 3-job parallel-then-gate pipeline:

```
┌───────────────────────────────────────────────────────────────┐
│                                                                │
│   changes (gate job, ~10s)                                     │
│    │                                                            │
│    │ Two independent checks gate the expensive jobs:            │
│    │  1. dorny/paths-filter@v4 — does this push/PR touch any   │
│    │     non-docs files? Outputs `code: true | false`.          │
│    │  2. `skip_dup` — a hand-rolled `gh api` query: does any   │
│    │     of the last 10 SUCCESSFUL runs of this workflow have  │
│    │     the same TREE hash? Outputs `duplicate: true|false`.  │
│    │     Catches push→PR redundancy: push to a branch passes,  │
│    │     the PR fires on a different commit SHA but identical  │
│    │     tree.                                                  │
│    │                                                            │
│    │ Combined output `should_run = code && !duplicate`.         │
│    │ Downstream jobs key off should_run.                        │
│    ▼                                                            │
│                                                                │
│   ┌─ Lint & Type Check ──────────┐                             │
│   │  astro check                  │                             │
│   │  eslint .                     │ runs in parallel            │
│   │  stylelint                    │ with the tests job          │
│   │  prettier --check <pr-diff>   │ (PR-scoped — see § Prettier │
│   │  (~30-60s when code changed)  │  idempotency + drift)       │
│   │  (npm audit moved to its own  │                             │
│   │   workflow — see § npm audit) │                             │
│   └───────────────┐                                             │
│                   │                                             │
│   ┌─ Unit & Integration Tests ─┐  │                             │
│   │  vitest run --coverage     │  │                             │
│   │  (~15-30s when code        │  │                             │
│   │   changed)                 │  │                             │
│   └────────────────┬───────────┘  │                             │
│                    │                ▼                           │
│                    └────────────────┬────────┐                  │
│                                      │        │                 │
│                                      ▼        │                 │
│                   ┌─ E2E Tests (Playwright) ──┴─┐               │
│                   │  build + radar stub           │              │
│                   │  playwright test              │              │
│                   │   --project=chromium          │              │
│                   │  (firefox/webkit: manual      │              │
│                   │   test-cross-browser.yml)     │              │
│                   └───────────────────────────────┘              │
│                                                                  │
│   When should_run is false (docs-only OR duplicate run): each    │
│   job runs a trailing "Skipped" step that reports success, so    │
│   branch protection requirements are satisfied without burning   │
│   CI minutes.                                                    │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

All three of these jobs are **required status checks** on the `master` ruleset (12237842) — PRs cannot merge until they pass, and `strict_required_status_checks_policy: true` additionally requires the branch to be up to date. A fourth required context, **Verify doc links**, comes from [docs-integrity.yml](../../../.github/workflows/docs-integrity.yml) rather than `test.yml` (see the config table below), and a fifth, **`lighthouse`**, from [lighthouse.yml](../../../.github/workflows/lighthouse.yml). The ruleset lists five contexts while `test.yml` supplies three of them.

**`lighthouse` is required** (confirmed against the ruleset API on 2026-09-27). Since 2026-09-26 the [Lighthouse CI](#lighthouse-ci-performance-budgets) job is a real CLS gate that reports on every PR (docs-only PRs get a skipped-steps success), which is what makes it safe to require. It was added in **Settings → Rules → Rulesets → 12237842**, because the classic PAT the `gh` CLI uses cannot write rulesets; any future change to the required list is the same manual step.

> **A second ruleset used to exist and no longer does.** This section previously documented ruleset `15011377` covering `feat/**` and `fix/**`, which blocked pushes to feature branches until checks passed — shifting test failures left instead of deferring them to PR time. `GET /repos/{owner}/{repo}/rulesets` now returns only `12237842`. Whether that was removed deliberately is **not recorded anywhere**, so this note states the observation rather than a conclusion: if you want push-time gating on feature branches back, it has to be re-created, and if it was retired on purpose, replace this paragraph with that decision.

#### Paths-filter syntax notes (load-bearing)

The gate job uses `dorny/paths-filter@v4` with a specific pattern that is easy to get wrong. Three gotchas surfaced during iteration:

1. **Extended-glob negation does not work**. `'!(**.md|src/docs/**|.claude/**)'` as a single filter entry is accepted by YAML but evaluated by picomatch as always-match, so the gate never fires. Use one negation per list item.
2. **Negation-only patterns need a catch-all**. With `predicate-quantifier: 'every'`, a list of only `!` patterns produces no file that satisfies "every pattern matches" — the catch-all `**` gives picomatch a positive match to start from, which the negations then whittle down.
3. **`base` must point at the pushed branch, not the default branch**. For push events, paths-filter defaults `base` to the repository default branch (`master`). A push to a feature branch therefore compares the branch against `master` — the full set of its unmerged commits — not just the files in that push, so a docs-only commit on top of a branch that already changed code still looks like a full code change. (This was found on the long-lived `dev` branch, retired 2026-05-31, where every push looked that way.) Setting `base: ${{ github.ref_name }}` triggers the action's "same branch" codepath, which compares against the previous commit on the pushed branch instead. It is ignored on `pull_request` events, where the PR's own base is used — which is why `lighthouse.yml`'s PR-only gate job omits it.

The correct pattern (mirrors the [dorny/paths-filter README](https://github.com/dorny/paths-filter#example-of-filtering-on-file-extension) canonical example):

```yaml
base: ${{ github.ref_name }} # compare against previous commit on pushed branch
predicate-quantifier: 'every'
list-files: json # emit matched files for diagnostics
filters: |
  code:
    - '**' # positive catch-all
    - '!**/*.md' # negations
    - '!src/docs/**'
    - '!.claude/**'
```

The job sets `permissions: { contents: read, pull-requests: read, actions: read }`. The first two let paths-filter use the GitHub API on PR events instead of falling back to git-based detection; `actions: read` is what the duplicate-run query below needs to list prior runs of this workflow.

If the gate misbehaves, check the **"Log gate decision"** step output — it prints `code=true/false`, `duplicate=true/false`, `should_run=true/false`, and the JSON-formatted list of matched files, so you can see exactly what the gate saw without having to re-derive the evaluation. If the matched-file count looks suspiciously large (e.g. dozens of files for a single-file push), the `base` configuration is wrong — paths-filter is diffing against the default branch instead of the previous commit.

#### Duplicate-run dedup (hand-rolled tree-hash query)

The gate job's `skip_dup` step dedupes on **tree hash** (content) rather than commit SHA. The canonical case it catches: a push to a branch passes all three checks → the PR fires the same workflow on a synthetic merge-ref SHA whose tree is identical (since `master` hasn't moved), so the second run is redundant work on content that's already been validated. When a match is found the gate's `duplicate` output is `true`; each downstream job's real steps skip and the "Skipped (docs-only or duplicate run)" step runs instead, reporting success to satisfy branch protection.

> **This used to be [`fkirc/skip-duplicate-actions@v5`](https://github.com/fkirc/skip-duplicate-actions)** and is now about 20 lines of shell — the action pinned Node 20, which GitHub deprecated. The replacement is deliberately dumber than what it replaced, and the differences below are behavioural, not cosmetic.

What the shell version actually does ([test.yml](../../../.github/workflows/test.yml), step `skip_dup`): query `actions/workflows/test.yml/runs?status=success&per_page=10`, fetch each run's commit tree hash, and compare against `git rev-parse HEAD^{tree}`. On a `pull_request` run it is preceded by one more step, `await_push` (below), which waits for a push run still validating the same head commit; otherwise that is the whole mechanism. Consequences worth knowing:

- **Concurrency: the PR run waits for the push run.** The old `concurrent_skipping: 'same_content_newer'` option deduped two _in-flight_ runs; the `status=success` query cannot, since an in-flight run is never `success`. That gap is what ran both suites in full on PR #590, opened 4 s after its push. The gate's `await_push` step ([scripts/await-push-run.sh](../../../scripts/await-push-run.sh)) closes it: on a `pull_request` run it polls `event=push` runs of `test.yml` on the PR head commit and waits while one is still going, then `skip_dup` sees the result as usual. The details that matter:
  - **It waits rather than reporting "skipped" at once.** Both runs report check runs with the same names on the head commit, and GitHub does not document which of two same-named check runs a required check honours. This repo has seen a cancelled push-run check block a PR whose PR run passed, which fits "earliest wins", and under that rule an early placeholder success could hide a later push failure. Waiting for the push run makes the rule irrelevant.
  - **The wait is advisory and fails safe.** The script always exits 0. A push run that fails or is cancelled, no push run at all (a fork PR, or a close+reopen of a PR whose push never ran), or an API error (counted as "nothing in flight") all end the wait, and the gate then behaves as it did before: a full run.
  - **The cap is the push run's age, not the wait's.** Only push runs created within `MAX_AGE_S` (45 min, above the push run's ~42-min timeout budget) count, so a push run wedged in `queued` or `in_progress` ages out on its own and a reopened PR waits at most the rest of that window.
  - **The gate's `timeout-minutes` is 50, not 2**, to hold that wait. The cost: a gate wedged by an outage now takes up to 50 minutes to fail.
  - **Exit 2 means a script or workflow bug.** The script exits 2 only on bad input (the inputs are workflow literals). That fails the gate, so every required check fails or skips and the PR is BLOCKED; read the `await_push` log, not the tests.
  - The workflow-level `concurrency.group` is still scoped by `github.event_name`, which is what keeps a waiting PR run and the push run from cancelling each other ([test.yml](../../../.github/workflows/test.yml)).

**The MCP Server Test Suite dedupes PR runs the same way, and only PR runs.** [test-mcp-server.yml](../../../.github/workflows/test-mcp-server.yml) had no dedup at all, so every PR opening repeated its push run. Its single job now starts with the same `await_push` step (`MAX_AGE_S` 15 min, job `timeout-minutes` 30), then a `dedup` step that sets `skip=true` only when a push run of that workflow **passed** on the PR head commit **and** the PR's merge tree equals the head commit's tree (so a PR whose base moved still validates its merge result). Every later step carries `steps.dedup.outputs.skip != 'true'`, combined with its own condition rather than replacing it (the coverage upload keeps `always()`). The job grants `actions: read` for the runs queries. Push runs never take this path, so the deploy chain is untouched: staging's `workflow_run` trigger requires `event == 'push'`, and production's `await-mcp-test-run.sh` polls `event=push`. The wiring is asserted by `tests/integration/workflow-await-push.test.ts`; the script's behaviour, against a stubbed `gh`, by `tests/integration/await-push-run.test.ts`.
- **Only successful runs dedupe** — the `status=success` filter. A duplicate of a failed run still triggers a fresh run. (The old `skip_after_successful_duplicate: 'true'` gave the same behaviour; the option is gone, the behaviour isn't.)
- **No event exemptions.** The old `do_not_skip: '["workflow_dispatch", "schedule", "merge_group"]'` list does not exist. Nothing is specially exempt now, including manual re-runs — see the troubleshooting section for what that does and does not imply.
- **Only the last 10 successful runs are examined.** An older duplicate outside that window is simply not found. That window is repo-wide, so a PR run whose `await_push` waited a long time on a busy day can find its own push run already pushed out of it, and runs in full. That's the safe direction, but it explains a `duplicate=false` after a wait.

Note the archived initiative doc [`_archive/MCP_SERVER_CI_CD_DEPLOY_BL-037.md`](_archive/MCP_SERVER_CI_CD_DEPLOY_BL-037.md) still describes the `fkirc` action. That is **intentional** — archived docs are kept verbatim as a record of what was true when the initiative closed. Do not "correct" them.

---

## Production deploy is latest-wins

[deploy-mcp-production.yml](../../../.github/workflows/deploy-mcp-production.yml) deploys the MCP Worker to production on every master merge that touches the Worker source, gated by the `mcp-production` GitHub Environment's required-reviewer approval (BL-037 Phase B).

Its concurrency is configured **latest-wins**:

```yaml
concurrency:
  group: deploy-mcp-production
  cancel-in-progress: true
```

**Why `true` and not `false`.** `wrangler deploy` publishes the **entire** Worker at a commit — it is not incremental — so deploying the newest SHA inherently includes every prior merge. There is never a reason to deploy a stale SHA once a newer one exists. `cancel-in-progress: true` means a new push **cancels the older un-deployed run** and carries the approval flag itself, so:

- An operator only ever has to approve the **latest** run, and approving it ships everything up to that SHA.
- The newest deploy is **independent of older ones** — a forgotten approval on an older run cannot block it.

**The failure this prevents (2026-07-01).** With the original `cancel-in-progress: false`, runs queued in strict arrival order — and a run parked in the environment approval `waiting` state **still occupies the group**. A June-03 production run sat un-approved in `waiting` and head-of-line-blocked **every** subsequent deploy for a month, including a radar FYI hotfix. Production silently drifted ~30 merges behind master. The fix flipped this flag; the durable lesson is that an approval gate must never be able to block newer runs behind it.

**The tradeoff `true` accepts.** If two deploys land within the ~1–2 min deploy window, the newer may cancel an in-flight `wrangler deploy`. This is safe: (a) Cloudflare version publishes are atomic — an interrupted upload doesn't half-publish, it just doesn't flip the route; (b) the cancelling run immediately redeploys the newer SHA; (c) the workflow's smoke probe verifies `/health.gitSha` matches the deployed commit before the run is green.

**Operator note.** Since BL-111 the production deploy's first step *waits* for the MCP suite (up to 5 min) rather than failing immediately, so a run sitting in that step for a minute or two is expected, not stuck. If a production deploy is genuinely stuck `waiting` (approval) or `pending` (queued), do **not** approve a stale older run to "unstick" the queue — cancel it (`gh run cancel <id>`), which releases the group and lets the newest run reach its own approval gate. Verify the live Worker afterward with `curl -s https://mcp.globalstrategic.tech/health` and confirm `gitSha` matches the intended commit.

---

## Tools installed

| Tool                                                                               | Role                                                                                                                                             | Config file                                                                                |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| [Prettier](https://prettier.io/)                                                   | Opinionated code formatter. Normalizes whitespace, quote style, trailing commas, line wrapping. Does NOT change program behavior.                | [.prettierrc.json](../../../.prettierrc.json), [.prettierignore](../../../.prettierignore) |
| [ESLint](https://eslint.org/)                                                      | Lint JS, TS, and Astro files. Catches real bugs (unused vars, unsafe types, dead code) — not style.                                              | [eslint.config.mjs](../../../eslint.config.mjs)                                            |
| [typescript-eslint](https://typescript-eslint.io/)                                 | ESLint plugin that adds TypeScript-aware rules                                                                                                   | (extends from eslint.config.mjs)                                                           |
| [eslint-plugin-astro](https://github.com/ota-meshi/eslint-plugin-astro)            | ESLint plugin for `.astro` file parsing and rules                                                                                                | (extends from eslint.config.mjs)                                                           |
| [eslint-config-prettier](https://github.com/prettier/eslint-config-prettier)       | Disables ESLint rules that would conflict with Prettier's formatting                                                                             | (extends from eslint.config.mjs)                                                           |
| [stylelint](https://stylelint.io/)                                                 | Lint CSS files AND scoped `<style>` blocks inside `.astro` files (via postcss-html custom syntax)                                                | [.stylelintrc.json](../../../.stylelintrc.json)                                            |
| [postcss-html](https://github.com/ota-meshi/postcss-html)                          | PostCSS custom syntax used by stylelint to parse `<style>` blocks inside `.astro` files                                                          | (referenced from .stylelintrc.json `overrides`)                                            |
| [stylelint-config-html](https://github.com/ota-meshi/stylelint-config-html)        | Shared stylelint config for HTML-like files; provides the `/astro` sub-export used in the `.astro` override                                      | (referenced from .stylelintrc.json `overrides`)                                            |
| [@astrojs/check](https://docs.astro.build/en/reference/cli-reference/#astro-check) | TypeScript type-check for `.astro` files (`astro check`)                                                                                         | [tsconfig.json](../../../tsconfig.json)                                                    |
| [Lightning CSS](https://lightningcss.dev/)                                         | Vite CSS transformer: parsing, bundling, minification, autoprefixing, modern-CSS down-leveling (nesting, `oklch`, `color-mix`, `light-dark`)     | [astro.config.mjs](../../../astro.config.mjs) → `vite.css.transformer`                     |
| [browserslist](https://github.com/browserslist/browserslist)                       | Canonical browser target list. Read by LightningCSS via `browserslistToTargets()` in `astro.config.mjs`; any future CSS/JS tool respects it too. | [package.json](../../../package.json) → `"browserslist"` field                             |
| [husky](https://typicode.github.io/husky)                                          | Installs git hooks automatically on `npm install`                                                                                                | [.husky/pre-commit](../../../.husky/pre-commit)                                            |
| [lint-staged](https://github.com/lint-staged/lint-staged)                          | Scope git-hook commands to only the staged files (keeps hooks fast)                                                                              | `package.json` → `"lint-staged"`                                                           |
| [prettier-plugin-astro](https://github.com/withastro/prettier-plugin-astro)        | Prettier plugin for parsing `.astro` files                                                                                                       | (referenced from .prettierrc.json)                                                         |

---

## Configuration file locations

| File                                                              | Purpose                                                                                         |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [package.json](../../../package.json)                             | `scripts`, `devDependencies`, `lint-staged`, `overrides`, `prepare`                             |
| [.prettierrc.json](../../../.prettierrc.json)                     | Prettier formatting rules (2-space, single quotes, 100-char line width, etc.)                   |
| [.prettierignore](../../../.prettierignore)                       | Files and directories Prettier will not touch (generated output, lock files, hand-curated data) |
| [.gitattributes](../../../.gitattributes)                         | `* text=auto eol=lf` — forces LF in the working tree on every platform, so `prettier --check` behaves the same locally as in CI. See § Line endings |
| [eslint.config.mjs](../../../eslint.config.mjs)                   | ESLint flat config — recommended rules + overrides for tests, node scripts, and browser globals |
| [.stylelintrc.json](../../../.stylelintrc.json)                   | CSS lint rules                                                                                  |
| [tsconfig.json](../../../tsconfig.json)                           | TypeScript config, including the `@/*` → `src/*` path alias and `moduleDetection: "force"` (both workspaces). Tests import nothing from vitest, so without it an import-less test file is a global script and its top-level names collide |
| [.husky/pre-commit](../../../.husky/pre-commit)                                   | Single line: `npx lint-staged`                                                                  |
| [.github/workflows/test.yml](../../../.github/workflows/test.yml)                 | Website CI pipeline (3 jobs + changes gate)                                                     |
| [.github/workflows/test-mcp-server.yml](../../../.github/workflows/test-mcp-server.yml) | MCP server CI (runs in parallel to the website Test Suite)                                |
| [.github/workflows/deploy-mcp-staging.yml](../../../.github/workflows/deploy-mcp-staging.yml) | Auto-deploys the MCP Worker to staging on a green MCP test run from a same-repo push (fork PRs refused, BL-111) (BL-037 Phase A). Binds the `mcp-staging` GitHub Environment — no protection rules, purely so the deploy credentials are environment-scoped instead of readable by every job in the repo (BL-111). Not to be confused with `[env.staging]` in `wrangler.toml`, which is a Cloudflare Worker environment |
| [.github/workflows/deploy-mcp-production.yml](../../../.github/workflows/deploy-mcp-production.yml) | Auto-deploys the MCP Worker to production on master merge, gated by the `mcp-production` GitHub Environment's required-reviewer approval (BL-037 Phase B). Concurrency is **latest-wins** (`cancel-in-progress: true`): a new push cancels any older un-deployed run, so an operator only ever approves the newest run and approving it ships all prior merges (`wrangler deploy` publishes the whole Worker at that SHA). See § Production deploy is latest-wins |
| [.github/workflows/rollback-mcp.yml](../../../.github/workflows/rollback-mcp.yml) | Manual `workflow_dispatch` rollback of the MCP Worker to a prior deployment ID; production rollbacks gated by the `mcp-production-rollback` environment's required reviewer (BL-037 Phase C). The staging arm binds `mcp-staging` — no reviewer, still self-service; it binds an environment purely so its Cloudflare credentials are environment-scoped rather than repository-scoped (BL-111). **Has never executed** — worth a low-stakes staging drill before an incident forces the first run |
| [.github/workflows/npm-audit.yml](../../../.github/workflows/npm-audit.yml)       | Production-dep vuln scan — weekly cron + lockfile-change trigger                                 |
| [.github/workflows/prettier-drift-check.yml](../../../.github/workflows/prettier-drift-check.yml) | Weekly cron + manual `workflow_dispatch` — runs `prettier --check .` repo-wide; opens a `tech-debt` Issue if drift accumulates (counter-pressure for the diff-scoped PR check; see § Prettier idempotency + drift) |
| [.github/workflows/docs-integrity.yml](../../../.github/workflows/docs-integrity.yml) | Runs `npm run test:docs` — the BL-089 doc link & anchor guard plus the `VARIABLES_REFERENCE.md` ↔ `variables.css` parity guard (`tests/integration/docs-variables-sync.test.ts`) plus the claude.ai/design sync guards (`tests/integration/design-sync-guards.test.ts`, BL-135: every class/token the `.design-sync/` docs name exists in `src/styles`; `build-css.mjs` ROOTS reaches every sheet; the specimens type-check via `tsc -p .design-sync`; every chrome slice in `extract-chrome.mjs` still resolves to a route + tag/hook in `.astro` source; `conventions.md` stays under the 28,000-char guard for the consumer's 32,000-char README truncation) plus the published-tool-count guard (`tests/integration/mcp-published-tool-count.test.ts`: every tool count published across `ARCHITECTURE.md`, `BREAKING_CHANGES.md`, `mcp-server/README.md` and `mcp-server/src/docs/testing/README.md`, on three different bases, bound to what `server.ts` / `tools/_local-only.ts` register) and the generated-bundle freshness guard (`tests/integration/mcp-generated-bundle-freshness.test.ts`: spawns `mcp-server/scripts/generate-regulations-index.mjs --check`, which re-renders the three committed `*.generated.ts` bundles in memory and diffs them against disk, catching one committed stale) and the i18n catalog guard (`tests/integration/i18n-catalog-parity.test.ts`, BL-153: every locale's `src/i18n/<locale>/<ns>.json` has exactly the English key set, its `.source.json` sidecar hashes match the current English so a translation cannot silently go stale, only the `tHtml` tag allowlist appears in strings, no empty strings). **The bundle-freshness guard makes this job spawn mcp-server tooling that loads prettier from the root `node_modules`** — covered by the existing root `npm ci` and cache paths, but a surprising dependency for a job named "Verify doc links". Runs on every PR + push to `master`. It exists as its own workflow because what these guards protect is markdown, so the commits that break them are docs-only diffs — the exact case `test.yml`'s `changes` gate skips. Its "Verify doc links" job **is a required branch-protection check** (added 2026-07-19; see CLAUDE.md § PR Requirements) |
| [.github/workflows/lighthouse.yml](../../../.github/workflows/lighthouse.yml) | PR-time Lighthouse CI — the `lighthouse` job blocks on CLS > 0.1 (desktop and mobile), behind a `changes` gate that reports a skipped-steps success on PRs that cannot move a score. A required check. See § Lighthouse CI |
| [.github/workflows/perf-dashboard.yml](../../../.github/workflows/perf-dashboard.yml) | Weekly cron (Sunday 02:00 UTC) + manual `workflow_dispatch` — collects Lighthouse history and deploys the trend dashboard. Not a check. See [PERFORMANCE_OBSERVABILITY.md](PERFORMANCE_OBSERVABILITY.md) |
| [.github/workflows/test-cross-browser.yml](../../../.github/workflows/test-cross-browser.yml) | Manual `workflow_dispatch` only — the full E2E suite as a chromium / firefox / webkit matrix, with the same build and radar-stub steps as `test.yml`'s chromium-only required job. Not a check |
| [.github/workflows/latency-probe.yml](../../../.github/workflows/latency-probe.yml) | BL-033 synthetic latency probe — cron (`30 */6 * * *`, 30 min after the Worker's radar-refresh cron) + manual `workflow_dispatch`; runs `mcp-server/scripts/probe-latency.mjs` against production, publishes a p50/p95 job summary + 90-day JSON artifact. Needs the `MCP_PROBE_KEY` secret. Deliberately NOT a required check — evidence collection, not a gate. See [LATENCY_PROBE.md](../../../mcp-server/src/docs/operations/LATENCY_PROBE.md) |
| [scripts/await-mcp-test-run.sh](../../../scripts/await-mcp-test-run.sh)           | The production deploy's pre-flight guard (BL-111) — polls the GitHub API for an MCP Server Test Suite verdict on the exact SHA being deployed, and refuses the deploy without one. Its **exit code is the contract** (0–6, table in the script header); the incident Issue body renders that table for the operator. Lives at repo root, not `mcp-server/scripts/`, because `mcp-server/**` is the first entry of both the test and production `paths` allowlists — a CI helper there would run the full MCP suite and queue a production approval on every edit. Guarded by `tests/integration/await-mcp-test-run.test.ts` (there is no shell lint in this repo) |
| [scripts/await-push-run.sh](../../../scripts/await-push-run.sh)                   | The PR-run dedup wait for `test.yml` and `test-mcp-server.yml` — on a `pull_request` run, waits while a recent `event=push` run of the same workflow is still validating the PR head commit, so the dedup can then skip the repeat. Advisory: always exits 0 (exit 2 only on bad input), capped by the push run's age. See § Duplicate-run dedup. Guarded by `tests/integration/await-push-run.test.ts` (behaviour) and `tests/integration/workflow-await-push.test.ts` (wiring) |
| [.github/dependabot.yml](../../../.github/dependabot.yml)                         | Automated dependency updates (npm + GitHub Actions). npm groups, in match order (Dependabot assigns an update to the **first** group that matches): `sentry` (`@sentry/*`, every update type — keeps the exactly-pinned `@sentry/browser` in lockstep with the version `@sentry/astro` pins, so no second SDK copy resolves beside the one Astro initializes; must stay above `production-patches`), `dev-dependencies` (dev minor/patch), `production-patches` (production patch). No `ignore` entries (the Sentry SDK hold was lifted 2026-12-10; see [§ SDK version pins](#sdk-version-pins)) |
| [.claude/hooks/hooks.config.json](../../../.claude/hooks/hooks.config.json)       | Tracked registration source for the Claude review-gate hooks (installed per-machine via `npm run setup:claude-hooks`; see § Claude Code review gates) |
| [.claude/hooks/](../../../.claude/hooks/)                                         | Gate scripts (`plan-review-gate.mjs`, `push-review-gate.mjs`) + installer (`install.mjs`) — unit-tested in `tests/unit/claude-hooks.test.ts` |

---

## Prettier style (this project)

Configured in [.prettierrc.json](../../../.prettierrc.json):

| Setting          | Value      | Effect                                                                       |
| ---------------- | ---------- | ---------------------------------------------------------------------------- |
| `singleQuote`    | `true`     | `'hello'` not `"hello"`                                                      |
| `trailingComma`  | `"es5"`    | Trailing commas where legal in ES5 (arrays, objects)                         |
| `printWidth`     | `100`      | Wraps long lines at 100 characters                                           |
| `tabWidth`       | `2`        | 2-space indentation                                                          |
| `semi`           | `true`     | Always use semicolons                                                        |
| `arrowParens`    | `"always"` | `(x) => x`, not `x => x`                                                     |
| `bracketSpacing` | `true`     | `{ a: 1 }`, not `{a: 1}`                                                     |
| `endOfLine`      | `"lf"`     | Unix line endings — enforced in the working tree by `.gitattributes`, see below |

### Line endings (`.gitattributes`)

[`.gitattributes`](../../../.gitattributes) sets `* text=auto eol=lf`, so **every text file is LF in
the working tree on every platform**, regardless of the operator's `core.autocrlf`.

This is load-bearing, not cosmetic. Prettier's `endOfLine: "lf"` means a CRLF working file fails
`prettier --check` even when its committed content is byte-correct. Before this rule, a Windows
checkout with git's default `core.autocrlf=true` left **607 files** failing `prettier --check`
locally while CI — which checks out on Linux — stayed green. (Three different denominators appear
in this section: ~873 files were CRLF on disk, 805 of them tracked-and-counted at the time of the
fix, and 607 is the subset Prettier actually checks — the rest are `.prettierignore`d or not file
types it handles.) It also made `git checkout -- <file>`
a trap: the restored file came back CRLF, prettier then failed on it, and `git status` showed
nothing wrong.

Because the index was already LF, adding the rule normalized the working tree only — no content
diff, no history rewrite. A fresh clone needs nothing. If you have a **stale clone** whose files are
still CRLF, renormalize with:

```bash
git add --renormalize .   # sanity check — stages nothing; the index is already LF

# WARNING: the next two lines discard uncommitted work. Commit or stash first.
# Between them `git status` shows every file as deleted — that is expected.
git rm --cached -r -q .   # drop the index's stat cache
git reset --hard          # re-materializes every file per .gitattributes
```

> Do **not** substitute `git checkout-index -a -f`. It skips any file whose index stat-cache entry
> still matches what is on disk — which is **exactly the stale-clone case**, because those CRLF
> files were *written by* a git checkout that recorded their stat as it went. On this repo it
> rewrote **1 of 805**, then exited 0 printing nothing. It *does* act on files that are missing or
> whose size changed since staging, so a scratch repo where you hand-write CRLF content will show
> it "working" — that is what makes it a convincing trap rather than an obviously broken command.
> Its exit code tells you nothing. The sequence above is deterministic.

`.sh` scripts and `.husky/pre-commit` *require* LF — a CRLF shebang breaks execution. The `.ps1`
scripts under `mcp-server/scripts/` are safe because **both Windows PowerShell 5.1 and PowerShell 7
parse LF-only script files**, including the here-strings in `Verify-AeEmission.ps1`; this does not
depend on which host an operator happens to use.

**Line endings are not the only edition trap, and the other one is worse.** `.ps1` files in this
repo must be **ASCII-only**, enforced by
[`tests/unit/scripts/powershell-scripts-ascii.test.ts`](../../../mcp-server/tests/unit/scripts/powershell-scripts-ascii.test.ts).
Windows PowerShell 5.1 — the shell that ships with Windows, so the one an operator following a
runbook is most likely to have — reads a script with no byte-order mark using the **ANSI code page**,
not UTF-8. A single em dash in a comment becomes mojibake, and when one of those bytes lands on a
quote character the parser loses string parity and the **entire file** fails to parse, reporting a
wall of `missing closing '}'` errors against lines that are perfectly correct. PowerShell 7 decodes
the same file as UTF-8 and parses it fine.

That asymmetry is why this needs a guard rather than care: **an author on pwsh 7 cannot see the
bug.** On 2026-09-09 an operator hit it running `Probe-DashboardSql.ps1`, and five of the six tracked
scripts turned out to be unparseable under 5.1 — including `Verify-AeEmission.ps1`, which
[GRAFANA.md](../../../mcp-server/src/docs/operations/GRAFANA.md) tells operators to run. Use `-` for
dashes, `->` for arrows, `...` for ellipses. Adding a BOM also fixes it, but ASCII survives an editor
or tool that rewrites the file.

The same guard rejects **PowerShell 7-only syntax** (`??`, `?.`, ternary, and the `&&` / `||`
pipeline chain operators), which are parse errors in 5.1 for the same all-or-nothing reason. If a
script genuinely needs 7, declare `#Requires -Version 7` — that fails with one clear line instead.

> **Verifying a `.ps1` change in `pwsh` proves nothing about 5.1.** To parse-check under 5.1 — prints `0` when the file is clean:
>
> ```powershell
> powershell.exe -NoProfile -Command { $e=$null; $t=$null; [System.Management.Automation.Language.Parser]::ParseFile('<absolute path>',[ref]$t,[ref]$e) | Out-Null; $e.Count }
> ```
>
> **The braces are load-bearing — do not rewrite this as a double-quoted `-Command "…"` string.** The outer shell expands `$e` and `$t` before the child ever sees them, so the child receives `=;=;…ParseFile(…,[ref],[ref])` and answers with a wall of parse errors. That failure looks exactly like the broken-script signal this section teaches you to recognise, which makes it worse than no instrument at all. (A single-quoted variant fails differently — native-argument quote stripping eats the quotes around the path.) An earlier version of this very note shipped the broken double-quoted form; it was caught in review by someone running it rather than reading it.

One consequence for macOS/Linux contributors, who were already unaffected in the working tree:
`text=auto` now also normalizes CRLF→LF **on commit**. If a fixture ever needs literal CRLF on disk,
give it an explicit `-text` override rather than relying on verbatim storage.

### What Prettier will NOT format

See [.prettierignore](../../../.prettierignore) for the full list. Notable entries:

- **Hand-curated data files**: `src/data/ma-portfolio/projects.json`
- **Regulatory map content collection**: `src/data/regulatory-map/` (one JSON file per regulation, curated manually)
- **Lock files**: `package-lock.json`
- **Generated output**: `dist/`, `.astro/`, `.vercel/`, `coverage/`, `playwright-report/`, `test-results/`
- **Archived initiative docs**: `src/docs/development/_archive/` (added 2026-07-15, BL-088) — archived docs are frozen verbatim point-in-time records; letting the pre-commit hook reformat them at `git mv` time would contradict the archive-verbatim policy and bloat move diffs

## Prettier idempotency + drift detection

Four-part defense against the class of bug that surfaced in PR #207 (a markdown italic-context escape regression introduced by hand-editing in PR #206; the file landed prettier-clean at PR #206 commit time but a later prettier patch version disagreed, blocking unrelated PR #207's CI on an untouched file):

1. **Pre-commit idempotency check** (`package.json` lint-staged): every chain runs `prettier --check` immediately after `prettier --write`. If `--write`'s output isn't its own fixed point at the currently-installed prettier version, the commit is rejected locally with prettier's standard error message. Contributors see the failure at commit time, not via CI on someone else's later unrelated PR. Catches the narrow class where prettier is internally inconsistent at commit time.

2. **Prettier pinned to an exact version** (`package.json` `devDependencies.prettier`): no caret. Every CI run installs exactly the same prettier version. Eliminates the patch-version-drift class that caused PR #207. To bump: edit `package.json` deliberately, run `npx prettier --write .` locally to flush any drift the new version surfaces, ship the bump alongside the cleanup in one PR.

3. **CI Prettier check is scoped to PR diff** (`.github/workflows/test.yml` "Prettier check (PR-diff scoped)" step): computes the changed-files list against the merge base via `git diff --name-only --diff-filter=AMRCT <base>...HEAD -- <prettier-relevant globs>` and only checks those files. Latent drift in unrelated files no longer blocks a PR. The trade-off is intentional: PRs validate their own changes, not the whole repo's hygiene.

   The `lint-and-typecheck` job's checkout uses `fetch-depth: 50` (not the default `1`) because the `push` event on a brand-new branch reports `github.event.before` as `0000…` and falls back to `git merge-base origin/master HEAD`. With a shallow HEAD that path exits 1 silently under `set -e` and prints no prettier output — making the failure look like a real lint failure when it's actually a missing-history failure. 50 covers any realistic feature-branch fork point and matches `git fetch origin master --depth=50` in the diff step. If a contributor's branch is >50 commits behind master, the step now fails loudly with a rebase-instruction error message instead of silently exiting 1.

4. **Weekly drift cron** (`.github/workflows/prettier-drift-check.yml`): runs `prettier --check .` against the whole repo every Monday 13:00 UTC (10:00 Sao Paulo). If drift exists, opens (or updates) a `tech-debt` + `prettier-drift` Issue listing the drifted files. The Issue is the visible counter-pressure that prevents latent drift from accumulating invisibly. Operator-triggerable via `workflow_dispatch` for ad-hoc validation.

**Why all four**: each layer catches a different class.
- (1) catches author-side prettier non-idempotency
- (2) closes the version-drift class at root cause
- (3) prevents one PR's latent debt from blocking another's CI
- (4) ensures the latent debt that (3) tolerates doesn't grow unbounded

If you see a `prettier-drift` Issue: run `npx prettier --write .` locally, open a cleanup PR with the resulting changes, close the Issue once merged.

---

## ESLint configuration notes

The [eslint.config.mjs](../../../eslint.config.mjs) uses the modern **flat config** format (not the legacy `.eslintrc`). Key points:

- **Strictness level**: "recommended" only — starts conservative to avoid drowning the initial rollout in violations. Stricter type-aware rules (`no-unsafe-assignment`, `strict-boolean-expressions`, etc.) can be layered on later.
- **`_`-prefixed names are allowed unused**: `const [_, value] = pair` and `function handler(_event, data)` are both fine. Matches standard Node/TS idiom.
- **Test files get `no-explicit-any: 'off'`**: test fixtures legitimately use `any` for mocks and untyped request bodies.
- **Browser globals are declared per-directory**: `window`, `document`, `navigator`, DOM types — all available in `src/**` and `tests/e2e/**` without import.
- **Node globals are declared for scripts**: `process`, `console`, `fetch`, `Buffer`, `TextDecoder`, `AbortSignal`, … — available in `scripts/**` and any `**/*.{cjs,mjs}` (which covers `mcp-server/scripts/**`), plus `vitest.config.ts`, `playwright.config.ts`, `eslint.config.mjs`. **This does not contradict § Banned globals in mcp-server below**: that ban is scoped to `mcp-server/src/**` and `mcp-server/tests/**` `.ts`/`.mts` files, which none of these globs reach. Plain scripts keep bare `process` and `Buffer`. Import-less web-standard globals a Node 22 script legitimately uses get added to this list (`eslint.config.mjs` § Per-file overrides) rather than suppressed inline.

### Import bans (`no-restricted-imports`)

Two config objects set this rule, both scoped to mcp-server source. **They overlap deliberately, and the overlap is load-bearing**: in flat config, when a later object sets the same rule id for a file the earlier object also matched, the later object's options **replace** the earlier ones rather than merging. A narrower block that lists only its own pattern therefore *deletes* the broader ban for the files it matches.

| Scope                        | Bans                            | Why                                                                                                                                                                                                                                                            |
| ---------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp-server/src/**`          | the live Inoreader client       | Radar reads come from the cached snapshot; a live call burns the shared upstream budget. ADR-0004 / BL-031.5.                                                                                                                                                   |
| Worker-reachable modules — `mcp-server/src/prompts/**`, `src/resources/**`, `server.ts`, `worker.ts`, `content/radar-snapshot-reader-worker.ts` | `content/radar-snapshot` — **plus a restatement of the Inoreader ban** | That module is `node:fs`-backed and resolves its cache dir from `import.meta.url`, which is `undefined` in the Worker bundle. `prompts/embed.ts` imported it, so every remote `prompts/get gst_radar_brief_today` failed with JSON-RPC `-32603` while stdio worked. Fixed in mcp-server 0.48.0. `tools/_local-only.ts` and `tools/radar-offline.ts` are deliberately excluded — they are the stdio-only surface and importing it is their job. |

The shared Inoreader pattern lives in a top-level `INOREADER_CLIENT_PATTERN` const referenced by both blocks, so the mandatory duplication can't drift. If you add a third scoped block, restate every pattern that applies to its files and add it to the const rather than copying the literal.

The radar pattern is anchored to the exact module (`**/content/radar-snapshot`, `…/radar-snapshot.ts`) — a bare `radar-snapshot*` glob would also match `radar-snapshot-reader`, which prompt code legitimately imports for the `SnapshotReader` type.

### Banned globals in mcp-server (`no-restricted-globals` + `no-restricted-syntax`)

Added by BL-137 ([ADR-0020](../adr/0020-workers-types-global-shadowing-immunity.md)), scoped to `mcp-server/src/**` and `mcp-server/tests/**`. Bare `Buffer`, `process` and `global` are errors.

`mcp-server/src/worker.ts` line 1 references `@cloudflare/workers-types`, whose `index.d.ts` is a global **script** declaring those three names at global scope (two of them `any`). A type-library reference is program-wide, so a bare use anywhere in the workspace silently loses its `@types/node` typing. The ban is what keeps the reference directive — which cannot be removed, see ADR-0020 — from mattering.

**Two rules, and both are required.** `no-restricted-globals` covers value positions ONLY; its implementation deliberately skips any reference whose parent is a type node. Run alone over `tests/integration/oauth-flow.test.ts`, whose `function b64url(buf: Buffer)` was one of the originally-broken sites, it reports nothing. The companion `no-restricted-syntax` rule uses a `TSTypeReference > Identifier[name='…']` selector to cover type positions.

Practical consequence when you hit one: for a **value** use, import it (`import { Buffer } from 'node:buffer'`, `import process from 'node:process'`) — but see ADR-0020 § Consequences, because the import alone resolves to `any` and the `process` sites need an explicit `NodeJS.Process` annotation. For a **type** use, annotate `Uint8Array` instead of `Buffer`; an import does not and should not silence the type rule. For byte length, prefer [`utf8ByteLength()`](../../../mcp-server/src/lib/utf8-bytes.ts).

Known holes, recorded rather than papered over — neither has a usage today, both were checked when the rules were written. The type-node skip list also covers `TSTypeQuery` and `TSQualifiedName`, so `typeof process.env` escapes both rules; and `globalThis.process` / `globalThis.Buffer` escape them too, since member access on `globalThis` is neither a restricted name nor a `TSTypeReference`. That second one is the obvious workaround for someone who hits the rule without reading its message.

### Ignored files

The following files are explicitly excluded from linting:

- Build output: `dist/`, `.astro/`, `.vercel/`, `coverage/`, `playwright-report/`, `test-results/`, `.cache/`, `node_modules/`, `public/`
- **`**/.wrangler/**`** (added 2026-08-04, BL-108) — Wrangler's build cache. The Worker integration tests use `unstable_dev`, which writes bundled Worker output here, so **after any `npm run test:mcp` these generated files added ~2,650 errors to `npm run lint`**. That matters more than it sounds: `lint` is one of the four authoritative validation commands, and the noise is not cosmetic — it buried a genuine one-line error in `mcp-server/src/schemas.ts` that only surfaced by grepping the output. If you see `lint` suddenly report thousands of errors in files you did not write, check for a newly generated directory rather than a newly broken rule.
- **`ds-bundle/**` and `.ds-sync/**`** (added 2026-08-16) — claude.ai/design sync artifacts, and the same failure mode as `.wrangler` above. `ds-bundle/` is the converter's generated output; it embeds a vendored React UMD build that alone contributed **~1,980 errors to `npm run lint`**, enough to make the command unusable. `.ds-sync/` is the skill's staged scripts plus their isolated dep tree. Both are gitignored and regenerated on every sync. The **authored** sources under `.design-sync/` are deliberately NOT excluded — they are hand-written, committed, and should be linted. See [CLAUDE_DESIGN_SYNC.md](./CLAUDE_DESIGN_SYNC.md).
- Minified vendor assets: `**/*.min.js`, `**/*.min.css`
- CommonJS files: `**/*.cjs` — the two Lighthouse CI configs and `prototypes/bl-035-hero-ambient-motion/generate.cjs`. Because they are ignored, the Node-globals override in § ESLint configuration notes only has an effect on `.mjs` files

---

## stylelint configuration notes

[.stylelintrc.json](../../../.stylelintrc.json) uses a **base config** (for plain `.css` files) plus a dedicated **`.astro` override** that enables stylelint to parse `<style>` blocks inside Astro components.

### How .astro scoped-style linting works

The `.astro` override uses two packages:

- **[postcss-html](https://github.com/ota-meshi/postcss-html)** — a PostCSS custom syntax that knows how to skip frontmatter and HTML, pluck out `<style>` contents, and hand them to stylelint for parsing
- **[stylelint-config-html/astro](https://github.com/ota-meshi/stylelint-config-html)** — a shared stylelint config that registers the Astro-specific file type and wires up defaults

The override block in `.stylelintrc.json`:

```json
"overrides": [
  {
    "files": ["**/*.astro"],
    "extends": ["stylelint-config-standard", "stylelint-config-html/astro"],
    "customSyntax": "postcss-html",
    "rules": { /* same rule set as base config */ }
  }
]
```

The base rules are duplicated inside the `.astro` override. **The reason previously given here — that stylelint's `extends` + `overrides` interaction does not inherit rules from the parent config — is wrong**, corrected 2026-09-02 by running it: a rule declared ONLY in the base block fires on a `.astro` file (and one declared only in the override does NOT fire on `.css`, which is the direction that matters). So the duplication is belt-and-braces, not load-bearing — but keep the two rule sets in sync anyway, because a rule added only to the override silently skips every plain stylesheet.

#### Design-token enforcement (added July 28, 2026)

Two rules enforce the "no hardcoded values" convention from [STYLES_GUIDE.md](../styles/STYLES_GUIDE.md). Both are declared in **both** rule blocks (base + `.astro` override).

| Rule                                                | Properties                                                     | Severity    | Effect                                                              |
| --------------------------------------------------- | -------------------------------------------------------------- | ----------- | ------------------------------------------------------------------- |
| `scale-unlimited/declaration-strict-value`           | `/color$/`, `fill`, `stroke`, `box-shadow`, `text-shadow`      | **error**   | A hardcoded color fails `lint:css`, the pre-commit hook, and CI      |
| `declaration-property-value-allowed-list`            | `font-size`                                                     | **error**   | A font-size that is not a `var()` token, a `pt` print size or an `em` fails `lint:css` (ADR-0043) |
| `declaration-property-value-disallowed-list`         | `padding`, `margin`, `gap`, `inset`, `top`/`right`/`bottom`/`left`, `outline-offset` and their longhands | **error**   | A rem or px spacing literal that has an exact token fails `lint:css` (ADR-0029; px since BL-151) |

Configuration notes — each of these is load-bearing, do not "simplify" them:

- **`expandShorthand: true`** means shorthands are checked at their color slot only. `border: 1px solid var(--x)` passes; `border: 1px solid #fff` fails. This is why `border`/`background`/`outline` are **not** listed as properties — listing them would flag the width/style tokens too.
- **`ignoreFunctions: false`** with `"/var[(]/"` in `ignoreValues` means "any value that references a token passes". That admits `light-dark(var(--a), var(--b))`, `color-mix(in srgb, var(--x) 12%, transparent)` and `rgba(var(--rgb), .5)` while still rejecting `light-dark(#fff, #000)` and `rgba(0, 0, 0, .5)`.
- Regexes in `ignoreValues` use a character class — `"/var[(]/"`. The double-backslash form (`"/var\\(/"`) also works, but the single-backslash spelling a maintainer reaches for first is **invalid JSON** and aborts stylelint with a "Bad escaped character" parse error. The character class sidesteps escaping entirely.
- `box-shadow`/`text-shadow` are not expandable shorthands, so they are listed explicitly; the numeric-length and `inset` entries in `ignoreValues` let their geometry through while the color slot is still checked.
- **Custom property declarations are never checked.** `--my-token: #c44040` is always allowed — that is how tokens are defined, and how the documented exceptions below stay legal.
- **The spacing rule is a DIFFERENT rule on purpose, and this is the one thing not to "simplify".** Adding `padding`/`margin`/`gap` to `scale-unlimited/declaration-strict-value` is the obvious move and a **silent no-op**: that rule's `ignoreValues` carries `/^-?[0-9.]+(px|rem|em|%)?,?$/`, which matches any bare number-plus-unit, so `padding: 1.5rem` is ignored by construction. `declaration-property-value-disallowed-list` is a core rule with no `ignoreValues` of its own, which is how it evades the trap instead of fighting it. It lists the ten on-scale rem values longest-first (so `1.5rem` cannot match as `1` plus a failed `rem`), with a leading `(?!.*calc\()` that preserves ADR-0028's ruling that a value inside `calc()` is a derived constant, and a `(?<![\w.-])` lookbehind so `21rem`, `12.5rem` and `-0.25rem` do not match. Its property list mirrors `spacing-token-floor.test.ts`'s `SPACING_PROPS` exactly — divergence would mean `top: 1rem` failing one instrument and passing the other. Since BL-151 it carries a **second pattern**, `(4|8|12|16|20|24|28|32|40|48)px`, with the same `calc()` exclusion and lookbehind (so `104px`, `0.4px` and `-4px` do not match); `1px`–`3px` stay legal as the micro-spacing exception because the scale's floor is 4px. `tests/integration/spacing-lint-rule.test.ts` proves both patterns fire by mutation, asserts each block holds exactly two, and binds both value lists to `variables.css`; **off-scale** spacing values are governed by `spacing-token-floor.test.ts`'s residual table, not by lint.
- `font-size` uses the core allow-list rule rather than the strict-value plugin. It was first split out because the two could not carry different severities under one rule key (font-size was a warning until ADR-0043). It stays split because the plugin's `ignoreValues` admits any bare number-plus-unit, the same trap the spacing rule avoids. `clamp(var(--a), 2vw, var(--b))` passes; `clamp(1rem, 2vw, 2rem)` fails. The list admits `/^[0-9.]+pt$/` (print sheets) and `/^[0-9.]+em$/` (sizes that follow their parent); the leading `[0-9.]+` is what keeps a `rem` literal out of the `em` pattern. `tests/integration/font-size-lint-rule.test.ts` proves the rule fires, by mutation, in all three sources, and `font-size-token-floor.test.ts` covers what an allow-list cannot: `pt` outside `@media print`, a size/colour token crossed between `font-size` and a colour property, and a `rem`/`px` literal hidden beside a token (`calc(var(--x) + 2px)`, a `var()` fallback) or in the `font` shorthand, all of which the unanchored `/var[(]/` lets through (ADR-0043).

**Documented exceptions** (all deliberate, and all recorded in STYLES_GUIDE.md or ADR-0043):

1. **`@media print` blocks** keep literal `#000`/`#fff`/`#ccc` — paper has no theme, so the token system is meaningless there. Wrapped in `/* stylelint-disable scale-unlimited/declaration-strict-value -- … */` with a justification.
2. **R/G/B slider affordances** in `SwatchControlStyles.astro` — a red/green/blue channel control must stay red/green/blue regardless of palette. Declared once as component-local custom properties (which the rule does not check) rather than repeated inline.
3. **Print font sizes are `pt`**, and only in print — paper has physical units. The allow-list admits `pt` everywhere, so the floor test fails one outside `@media print` (ADR-0043 § 4).
4. **`em` font sizes** stay relative where they must follow their parent: inline `code` at `0.9em`, disclosure glyphs at `0.6em` (ADR-0043 § 5).

#### `no-invalid-position-declaration` — re-enabled for `.astro` (2026-09-27)

The rule is active for both `.css` and `.astro`. From 2026-06 to 2026-09 the `.astro` override set it to `null`: as of stylelint 17.13.0 it fired false positives on HTML **inline `style="…"` attributes** in `.astro` markup (an inline style is declaration-only, so "declaration after a nested rule" is nonsensical there) — it flagged 983 such attributes across 17 components with zero real `.css` violations, and `--fix` cannot resolve them. This surfaced as a hard `lint:css` failure on every Dependabot dev-dependency bump that pulled stylelint ≥17.13 (e.g. PRs #263, #267). Suppressing it for `.astro` unblocks those bumps while keeping the rule active for real stylesheets.

**Re-enabled 2026-09-27 on stylelint 17.15.0.** With the rule on, `src/**/*.astro` reports **zero** violations (17 components still carry inline `style="…"` attributes), and a probe file with a genuine misplaced declaration in a `<style>` block is flagged, so the upstream false positive is fixed. If a future bump regresses it, restore the `null` in the `.astro` override and record the version here.

### Running stylelint

```bash
npm run lint:css           # lint src/**/*.{css,astro}
npx stylelint "src/**/*.{css,astro}" --fix   # auto-fix what can be fixed
```

The pre-commit hook runs `stylelint --fix` on staged `.css` and `.astro` files. `.astro` files ALSO pass through `eslint --fix` and `prettier --write` in the same hook.

### `@layer` support

The base and override configs both register `layer` as an allowed at-rule (`at-rule-no-unknown: [true, { "ignoreAtRules": ["import", "layer"] }]`) so CSS cascade layer declarations parse cleanly if one is ever introduced.

**No CSS under `src/styles` uses the at-rule.** This section previously described a live `@layer reset, tokens, utilities, components, theme, overrides;` scheme; no such scheme exists, and the cascade is plain source order throughout. That matters — source order at equal specificity is exactly what made `.container`'s responsive gutter rules sit dead in `components/buttons.css` for months, shadowed by the base rule that `global.css` declares after importing it. Introducing layers would be a real architectural decision needing its own ADR; permitting the at-rule in lint config is not that decision.

### `:global()` is allowed only in `.astro`

`selector-pseudo-class-no-unknown` ignores `global` in the `.astro` override only. Astro compiles `:global()` away inside a `<style>` block, but in a plain `.css` file it reaches the browser as an unknown pseudo-class, and the browser drops the whole rule. The base config used to ignore it too, so three `.brutal-faq__answer` rules in `cards.css` shipped dead from at least April 2026 until 2026-11-03: the only signal was a minify warning in the build log. Two came back as they were written, for paragraph spacing. The third, which would have made FAQ links teal and underlined, was deleted: they follow the site-wide link rule in `global.css`.

### Complexity rules in the `.astro` override

Phase 3 commit 0c enabled a tighter complexity rule set in the `.astro` override only. These rules are too noisy for legacy `global.css` but are cheap wins in naturally bounded scoped blocks:

- `max-nesting-depth: [3, { ignoreAtRules: [media, supports, container] }]` — prevents deeply nested scoped rules; `@media`, `@supports`, and `@container` don't count toward the depth since they're conditional wrappers, not selector nesting
- `selector-max-compound-selectors: 4` — caps the number of compound selectors in any single selector (e.g., `.a .b .c .d .e` would fail)
- `declaration-block-no-shorthand-property-overrides` — flags patterns like `background-color: red; background: blue;` where the longhand is silently overwritten
- `shorthand-property-no-redundant-values` — flags `padding: 0 0 4px 0` (redundant trailing `0`) and similar; auto-fixable
- `declaration-block-no-redundant-longhand-properties` — flags patterns where multiple longhand declarations could be consolidated into a shorthand

Phase 9 (item #7) enabled two specificity rules at **warning** severity in both the base and `.astro` override:

- `selector-max-specificity: "0,4,1"` — caps specificity to 4 classes + 1 element. The `0,4,1` threshold accommodates `:global(html.dark-theme) .foo .bar .baz` patterns common in hub tool dark-theme overrides
- `no-descending-specificity: true` — flags selectors whose specificity is lower than a preceding selector for the same property, which often indicates unintended cascade order

**Baseline ratchet**: 58 warnings when the rules were enabled (2026-04-13: 4 `selector-max-specificity` + 54 `no-descending-specificity`); re-measured 2026-09-27 at 0 + 2 (`npx stylelint "src/**/*.{css,astro}" -f json`). New code must not increase the count — nothing enforces this, since warnings do not fail `lint:css`, so re-measure before citing it.

### Specimen styles in brand.astro

Brand-page specimen overrides (search, filter, modal, stats, CTA box) were moved from `global.css` into [brand.astro](../../pages/brand.astro) `<style is:global>` during Phase 9. The `stylelint-disable no-duplicate-selectors` guards were removed since the styles are now colocated with their only consumer.

---

## Accessibility testing

The project uses [axe-core](https://github.com/dequelabs/axe-core) via `@axe-core/playwright` for automated **WCAG 2.1 AA + 2.2 AA** scanning.

### Running locally

```bash
npm run test:a11y        # Scans every PAGES route: axe + orphan classes
```

This runs `tests/e2e/accessibility.test.ts`. The route list lives in that file's `PAGES` array — read it there rather than duplicating it here, because a copy in this doc rots (it did: it named 9 routes for a suite that scanned 22). It covers the marketing pages, the legal/confirmation pages, `/404`, all four `/hub/library/*`, the hub gateways and all seven tool pages, the six `/hub/mcp/*` pages (including the trial signup, BL-155), `/brand` and `/hub/radar/`, plus the Spanish and Portuguese About routes (BL-153). **Routes, not pages**: `/hub/mcp/docs/` is scanned three times, so those six pages are eight entries. No route count is published here or in the test's header any more — every stale value either carried came from adding a route and adjusting the number by memory; count the array. Each route also runs the orphan-class scan (BL-116, `tests/e2e/helpers/orphan-classes.ts`): every class in the DOM needs a CSS rule, or a per-route `ALLOWED_UNSTYLED` entry naming the script or test that selects it; a stale entry fails.

`/hub/radar/` waits for its `server:defer` island to resolve before scanning. CI's E2E jobs bind the radar snapshot stub, so the scan covers the real feed items. Locally, with no `MCP_KEY_WEBSITE_RADAR` bound, it scans the shell plus the empty state; bind `npm run radar:stub` to cover the items.

The `wcag22aa` tag was added 2026-08-03 and selects exactly one rule — `target-size` (re-checked on the installed axe-core 4.13.0 with `axe.getRules(['wcag22aa'])`). It enforces the AA half of the touch-target ruling (24×24) on every scanned route; `tests/integration/touch-target-floor.test.ts` enforces the 44px AAA floor on the guarded families from source. See [BRAND_GUIDELINES § Accessibility](../styles/BRAND_GUIDELINES.md#accessibility).

### How the ratchet works

- **Critical violations**: must always be zero — blocks merge
- **Serious violations**: new violation IDs must be zero; pre-existing ones can be tracked in a `KNOWN_SERIOUS` map of max node counts, keyed by route NAME rather than path (of the three entries under `/hub/mcp/docs/`, two share the bare path — the Jobs lens collapsed and expanded — and see different node counts; the third carries a hash)
- **Moderate/minor**: logged for visibility, not enforced

`KNOWN_SERIOUS` is **currently empty**, and that is the finished state rather than an unfilled one — its last 16 entries were all the same active-nav-link contrast node, closed 2026-08-03. Two guards flank it and both matter the moment anything is added: the ratchet fails on _exceeding_ a baseline, and a stale-baseline guard fails on falling _under_ one, so an entry of `n` asserts exactly `n`. Prefer deleting an entry that reaches zero over zero-valuing it — with no entry, a regression fails as an **unknown** serious violation, which is louder.

### Shared helper

`tests/e2e/helpers/a11y.ts` exports `checkA11y(page)` which returns violations categorized by severity. Import it in any E2E test:

```typescript
import { checkA11y, formatViolations } from './helpers/a11y';

const results = await checkA11y(page);
expect(results.critical).toHaveLength(0);
```

### Coverage reporting

`npm run test:coverage` reports line coverage via `@vitest/coverage-v8` over `src/utils/**`, `src/data/**/*.ts`, each tool page's DOM-free `src/scripts/*/logic.ts` and TechPar's `src/scripts/techpar/state.ts` ([ADR-0042](../adr/0042-tool-page-client-scripts.md)), minus the browser-only modules listed in `vitest.config.ts` (covered by E2E instead). The threshold is **70% lines**; CI's Unit & Integration Tests job runs with coverage, so dropping below it fails a required check.

## Lighthouse CI (performance budgets)

**See [PERFORMANCE_OBSERVABILITY.md](PERFORMANCE_OBSERVABILITY.md) — the authoritative reference for the performance observability stack** (Lighthouse CI on every PR, the historical-trend dashboard at <https://performance.globalstrategic.tech>, the GitHub Actions workflows automating both, and the supporting scripts).

In brief, only the bits a developer hitting this section likely needs:

- Configs: [`lighthouserc.cjs`](../../../lighthouserc.cjs) (desktop) and [`lighthouserc.mobile.cjs`](../../../lighthouserc.mobile.cjs) (mobile) at the repo root
- PR-time workflow: [`.github/workflows/lighthouse.yml`](../../../.github/workflows/lighthouse.yml) — the `lighthouse` job runs on every PR to `master` and **blocks on CLS** (> 0.1, desktop or mobile, the only `error`-level assertion; the rest warn). A `changes` gate job (`dorny/paths-filter`) skips the audit steps when every changed path is `**/*.md`, `.github/**` or `mcp-server/**`, and the job still reports success — so it is safe as a required check (see [§ required checks](#on-every-push-to-master-feat-fix-feature-dependabot-docs-chore-and-prs-to-master)). Both audits keep `continue-on-error` so mobile and the summary always run; a final **Enforce Lighthouse assertions** step fails the job if either audit failed. No `LHCI_GITHUB_APP_TOKEN` — per-URL statuses from the two presets would collide on one context
- Run locally: `npx lhci autorun --config=lighthouserc.cjs` (desktop) or `--config=lighthouserc.mobile.cjs` (mobile)
- Adjust budgets: edit `ci.assert.assertions` in the relevant config; document the why in the commit message

---

## Environment variables

All environment variables are declared in `astro.config.mjs` → `env.schema` using Astro's `envField` helper. This is the **single source of truth** for what vars the app needs, their types, defaults, and access levels.

### How to access env vars

| Context | Import from | Example |
| --- | --- | --- |
| Server-side code (`src/lib/`, `.astro` frontmatter) | `astro:env/server` | `import { INOREADER_APP_ID } from 'astro:env/server'` |
| Client-side code (`<script>`, client components) | `astro:env/client` | `import { PUBLIC_GA_MEASUREMENT_ID } from 'astro:env/client'` |
| Vite built-ins (`PROD`, `DEV`, `MODE`) | `import.meta.env` | `import.meta.env.PROD` (these are NOT custom vars) |
| Build-time config (`astro.config.mjs`) | `process.env` | Only for vars read before Astro initializes (Sentry auth token) |

### Rules

- **Never use `process.env` in `src/`** — ESLint `no-restricted-properties` enforces this. Use `astro:env/server` or `astro:env/client` instead. **One recorded exception**: `src/i18n/locales.ts` reads `PUBLIC_I18N_LIVE_LOCALES` from `process.env` under an inline `eslint-disable-next-line`, because `astro.config.mjs` imports that module before Astro's env layer exists (same reason the config itself uses `process.env`). It is a build/dev-server input, never read by page scripts — see [LOCALIZATION.md § Testing](LOCALIZATION.md#testing).
- **Server secrets** (`access: "secret"`) are never inlined into the build output. They're resolved at runtime by the Vercel adapter — which is what lets a `server:defer` island like `RadarFeed.astro` read `MCP_KEY_WEBSITE_RADAR` from `astro:env/server` and fetch with it during render — including on the island's own uncached invocation, which runs per pageview rather than per ISR revalidation (see [RADAR.md § What a pageview costs](../hub/RADAR.md)).
- **Public vars** (`access: "public"`) are inlined at build time. Use the `PUBLIC_` prefix convention.
- **`.env` file** is for local development only (loaded by Astro dev server). Production vars are set in Vercel dashboard.
- **`.env.example`** documents all vars with placeholder values. Keep it in sync when adding new vars.
- **`mcp-server/src/worker.ts` and `mcp-server/src/auth/**` are blocked from raw `console.*`** by ESLint's `no-console` rule (added in BL-032 Phase 2). Use [`safeLog()`](../../../mcp-server/src/auth/safe-logger.ts) — it's the only call site permitted to invoke `console.log` directly (via a single `eslint-disable-next-line`). The reason: a careless `console.log(request.headers)` on a Worker fetch handler dumps the `Authorization` bearer token into `wrangler tail` and Sentry. The stdio entrypoint (`mcp-server/src/index.ts`) is exempt — stdio MUST use `console.error` for diagnostics; `stdout` is reserved for MCP protocol traffic.

### Testing

Vitest can't resolve `astro:env/*` virtual modules. Test stubs live at:
- `tests/__mocks__/astro-env-server.ts` — exports `undefined` for all server vars
- `tests/__mocks__/astro-env-client.ts` — exports defaults for public vars
- `tests/__mocks__/astro-middleware.ts` — stands in for `astro:middleware`

Tests that need specific env values should use `vi.mock('astro:env/server', () => ({ ... }))` with `vi.hoisted()` for the factory object.

---

## Error monitoring (Sentry)

The site uses [@sentry/astro](https://docs.sentry.io/platforms/javascript/guides/astro/) for error monitoring, configured as an Astro integration in `astro.config.mjs`.

| Config file               | Purpose                                              |
| ------------------------- | ---------------------------------------------------- |
| `sentry.client.config.ts` | Client-side init — error capture + error-only replay |
| `sentry.server.config.ts` | Server-side init — SSR error capture (Radar page)    |
| `astro.config.mjs`        | Integration registration + source map upload config  |

**Key settings**: No PII (the restrictive `dataCollection` baseline in `sentry.data-collection.ts`, passed to both inits), no performance tracing (`tracesSampleRate: 0`), error-only replay (`replaysOnErrorSampleRate: 1.0`), disabled in development (`enabled: import.meta.env.PROD`). DSN is imported from `astro:env/client` (declared in env schema).

**Environment variables**:

- `PUBLIC_SENTRY_DSN` — declared in env schema, set in Vercel (Production + Preview)
- `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` — optional, for source map upload

**Error tags used in `captureException`** (a grep of `tags: {` in `src/`, 2026-09-27): `area:portfolio-data`, `area:regulatory-map`, `area:techpar-calculation`, and `feature:ambient-motion` (`src/scripts/ambient/loader.ts`, `src/scripts/palette-manager.ts`). `area:inoreader-api` and `area:redis-connection` emit sites were deleted with the website's Inoreader client + Redis usage in BL-032.8 Phase B; `area:file-cache` / `area:palette-manager` no longer exist in source either.

**Viewing errors**: Log in to [sentry.io](https://sentry.io), select the `gst-website` project. Filter by tag (`area:regulatory-map`) to see specific subsystem failures.

### Alert rules

Configure these in the Sentry dashboard under **Alerts → Create Alert Rule** for the `gst-website` project:

| Rule                                    | Condition                                            | Action         |
| --------------------------------------- | ---------------------------------------------------- | -------------- |
| New issue                               | A new issue is created                               | Email (owner)  |
| High-volume errors                      | >10 events/hour on any page                          | Email (owner)  |

These rules are configured externally in Sentry's UI, not in code. This table used to list two more, keyed on `area:inoreader-api` and `area:redis-connection`; nothing emits those tags any more (see above), so such rules can never fire — delete them in Sentry if they are still configured. A tag-filtered rule is only as good as the `captureException` calls that set its tag.

### Source map upload

Source maps enable readable stack traces in Sentry. The `sentry()` integration is conditionally included in `astro.config.mjs` — only when `SENTRY_AUTH_TOKEN` is present. This means local builds and CI have zero Sentry overhead.

When the token is set (Vercel production), `@sentry/astro` automatically:
- Enables `sourcemap: 'hidden'` for every build
- Detects Vercel output directories (`{.vercel,dist}/**/*`)
- Uploads the maps and deletes the client ones

**Never set `vite.build.sourcemap` in `astro.config.mjs`.** The integration only deletes maps it enabled itself, so an explicit value leaves them in the output. That setting stood from April 2026 until 2026-11-03, on the belief that Astro's client build ignored the integration's config, which it does not, and production served every client `.map` publicly. A unit test now fails if the setting returns. `silent: true` hides upload and delete failures from the build log, so verify in production: a `.js.map` URL returns 404, and the release has its bundles under [Source Maps](https://gst-7o.sentry.io/settings/projects/gst-website/source-maps/) (126 and 30 files on 2026-11-03). Builds without the token generate no maps at all.

**Telemetry**: Disabled (`telemetry: false`).

**Required env vars** (Production only — do NOT add to `.env` locally):

- `SENTRY_AUTH_TOKEN` — create an Organization Token at sentry.io → Settings → Developer Settings → Organization Tokens. See [SENTRY_MANUAL_SETUP.md](./SENTRY_MANUAL_SETUP.md)
- `SENTRY_ORG` — your Sentry organization slug
- `SENTRY_PROJECT` — the project slug (e.g., `gst-website`)

Add all three to **Vercel → Project Settings → Environment Variables** (Production only).

**A Sentry bump is not tested by its own preview deploy.** Preview builds have no token, so they never load the integration. The first build that runs `@sentry/astro`'s Vite plugins is the production deploy after the merge. Before merging a `@sentry/astro` bump, run the integration locally with placeholder values (the failures below happen before any upload is attempted):

```bash
SENTRY_AUTH_TOKEN=x SENTRY_ORG=x SENTRY_PROJECT=x npx astro sync
```

### SDK version pins

`@sentry/astro` and `@sentry/browser` are pinned exactly, to the same version (`11.29.0` since 2026-12-28). `@sentry/browser` must stay exact so it cannot drift from the version `@sentry/astro` pins, which would put a second SDK copy in the client bundle. The `sentry` Dependabot group is meant to move them together. `@sentry/cloudflare` (`mcp-server`) floats on a caret, kept at the same floor so the tree holds one `@sentry/core`.

**Do not merge split Sentry PRs one at a time.** On 2026-12-11 Dependabot opened the three packages as separate PRs (#629, #631, #632) despite the group, which has existed since 2026-09-27. Merging #629 or #631 alone would have desynchronised the exact pins. They were replaced by one combined bump to `11.28.0` (2026-12-22), checked with the placeholder-credential `astro sync` above, `npm run build` (the client bundle carries only `11.28.0`), the `mcp-server` typecheck and `test:mcp`. `11.29.0`, a day old at the time, was passed over as too new to have been yanked or patched. The lockfile's six dropped `libc` fields are npm 10 vs 11 churn, not a dependency change. It happened again on 2026-12-28 (#646, #649, #650), and the three were replaced the same way by one bump to `11.29.0`, with the same checks.

**History: the 11.15–11.16 hold (2026-11-23 to 2026-12-10).** `.github/dependabot.yml` skipped both packages at `>= 11.15.0, < 11.17.0`, and they stayed on `11.14.0`. The hold was lifted when `11.23.0` passed the placeholder-credential `astro sync` above and `npm run build`. That combined bump replaced Dependabot #622–#624, and the `@sentry/bundler-plugins → glob` override came out with it (see the package overrides list in [§ npm audit policy](#npm-audit-policy)).

- **Why.** `@sentry/astro` `11.15.0` added a `sentry-astro-server-release` Vite plugin whose `transform` hook reads `this.getModuleInfo(id).isEntry` on every SSR transform, build or not. Vite 8's dev-server plugin container, which `astro sync` uses, throws on that property (`The "isEntry" property of ModuleInfo is not supported`), so `astro sync` fails with `GenerateContentTypesError`. In a real build the property is supported. That is why `11.14.0`'s `serverInit` plugin, which reads it only when `isBuild`, has always worked. The Dependabot PR (#584) went green because its preview skipped the integration, and the production deploy of the merge then failed. Production kept serving the previous build.
- **What was measured.** With placeholder credentials, `astro sync` fails on `11.15.0` and `11.16.0` and passes on `11.12.0` and `11.14.0`. A full `npm run build` passes on `11.14.0`. `11.17.0` (published 2026-11-23T17:50Z) declares the plugin `apply: 'build'`. Measured in a scratch copy about 15 minutes after it was published: `astro sync` and `npm run build` pass, the client bundle carries only `11.17.0`, `npm audit --omit=dev` reports 0, and the lockfile has a single hoisted `@sentry/core` (on `11.14.0`, `@sentry/cloudflare` holds the top-level copy at `11.15.0` and the browser SDK nests its own). The pins stayed on `11.14.0` anyway, because a release that new had not had time to be yanked or patched.
- **Why a bounded range.** The skip covered only the broken releases, so Dependabot kept offering `11.17.0` and later, security updates included.

### Privacy and consent evaluation

Evaluated 2026-04-13:

- **Pure error capture** (`captureException`, `captureMessage`): Classified as **legitimate interest** under GDPR — diagnostic data for maintaining service reliability. No consent required.
- **Error-only replay** (`replaysOnErrorSampleRate: 1.0`): Records DOM state only when an error occurs. Arguably still legitimate interest since it is diagnostic, not behavioral tracking. No session replay for general browsing.
- **No PII**: the shared `dataCollection` baseline (`sentry.data-collection.ts`) disables user info (including inferred IP addresses), cookies, request/response bodies and database query data, and denylists IP-bearing headers and URL query params. SDK v11 replaced `sendDefaultPii` with `dataCollection` and made an **unset** value collect all of these, so the baseline must stay explicit on every `Sentry.init` — `tests/unit/sentry-instrumentation.test.ts` checks both. **Every key is set, and the type system enforces it** (since 2026-12-22, SDK `11.28.0`): the website baseline and the Worker's `DATA_COLLECTION` (`mcp-server/src/observability/sentry.ts`) both `satisfies` an exhaustive type (the SDK's `ExhaustiveDataCollection`, mirrored locally on the website because `@sentry/astro` does not re-export it), so `astro check` and the `mcp-server` typecheck fail when an SDK update adds a category, which would otherwise be collected by default. That check found three keys the baseline had left at their defaults: `stackFrameVariables` (default on: local variable values in stack frames, which can hold request data or tool input; now **off**), `mcp` (would fall back to the `genAI` setting, already off; now off explicitly) and `frameContextLines` (5 lines of source code around a frame; kept at 5, as it carries code, not visitor data).
- **Decision**: Keep current configuration as legitimate interest. Re-evaluate when [BL-001 (cookie consent)](./BACKLOG.md#bl-001-cookie-consent-and-gdpr-compliance) ships a cookie consent banner — at that point, consider gating replay behind analytics consent while keeping error capture ungated.

---

## Browser support

The project declares its supported browsers in the `"browserslist"` field of [package.json](../../../package.json):

```json
"browserslist": [
  "defaults",
  "Safari >= 14",
  "not IE 11"
]
```

- **`"defaults"`** resolves via [browserslist](https://github.com/browserslist/browserslist) to `> 0.5%, last 2 versions, Firefox ESR, not dead` — a standard modern-browser target set covering ~95%+ of global traffic.
- **`"Safari >= 14"`** is an explicit floor that keeps older Safari in the target set. This is load-bearing: without it, LightningCSS would decide the `-webkit-` prefixed form of properties like `backdrop-filter` is unnecessary and strip it, breaking legacy Safari.
- **`"not IE 11"`** is a defensive exclusion; IE is already dead in `defaults` but the explicit line documents the decision.

### How browser targets are used

Several parts of the build read from the `browserslist` field automatically:

1. **LightningCSS** (via [astro.config.mjs](../../../astro.config.mjs)) — reads browserslist at config load time via `browserslistToTargets(browserslist())`, then uses the resolved targets to:
   - Down-level modern CSS features (nesting, `oklch`, `color-mix`, `light-dark`)
   - Add vendor prefixes where needed (`-webkit-backdrop-filter`, `-moz-appearance`, etc.)
   - Strip unnecessary vendor prefixes when all targets support the unprefixed form
2. **Any future tools** that respect the [browserslist standard](https://github.com/browserslist/browserslist#shareable-configs) — autoprefixer, stylelint browser-compat rules, ESLint compat plugins, Vite's own esbuild fallback — will all read from the same source of truth without extra config.

### Vendor prefix policy (load-bearing)

**Do not manually write vendor-prefixed CSS properties** (`-webkit-backdrop-filter`, `-moz-user-select`, etc.) in source. LightningCSS is the authoritative prefix-adder, driven by the browserslist config.

If source contains BOTH a prefixed and unprefixed form of the same property with identical values, LightningCSS treats them as duplicates and ships only one (normally the one matching its internal target logic), which can silently break support in browsers that need the other form. The only safe pattern is to write the unprefixed form and let LightningCSS handle prefixes:

```css
/* Correct — LightningCSS adds -webkit- prefix for Safari 14 automatically */
.frosted {
  backdrop-filter: blur(3px);
}

/* WRONG — caused the Phase 3 regression where Firefox users lost frosted glass */
.frosted {
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px); /* don't do this */
}
```

This policy is enforced socially (code review + STYLES_GUIDE.md note) rather than mechanically. A stylelint rule could catch it; none is configured and none is tracked.

### Changing browser support

If you need to add or remove supported browsers:

1. Edit the `"browserslist"` field in `package.json`.
2. Run `npx browserslist` to see the resolved target list and confirm it's what you expect.
3. Run `npm run build` and eyeball the CSS output diff for any unexpected prefix additions or removals.
4. If shipping a visible behavior change, coordinate with the design review.

---

## npm audit policy

Production-dep audit lives in its own workflow at [.github/workflows/npm-audit.yml](../../../.github/workflows/npm-audit.yml). It runs on:

- **Weekly cron** (Mondays 06:00 UTC) — catches advisories published between lockfile changes.
- **Lockfile-change push or PR** — runs the moment a dependency is added, so new vulnerabilities are surfaced at the PR diff rather than at the next weekly cron tick.
- **Manual `workflow_dispatch`** — for ad-hoc verification after editing the `overrides` block.

```bash
npm audit --audit-level=moderate --omit=dev
```

Moved here from the main Test Suite (2026-05-31): the audit result is a function of the lockfile only, so running on every code push was pure waste.

**Why `--omit=dev`**: dev-only advisories (e.g., `@astrojs/check` → `yaml-language-server` → `yaml`) affect local development tooling but never reach users. **Production dependencies must stay at zero advisories — that is the enforced gate.** Dev-only advisories are tolerated **at any severity, including high**, and revisited case-by-case; the deciding question is reachability, not the CVSS band, because a flaw in a CLI that runs on a developer's machine or in CI has a different threat model from one in code served to users.

Two consequences worth stating, since the severity-blind rule is easy to misread as laxness:

- **Tolerated is not ignored.** Each dev-only advisory should have a named chain and a reason it cannot reach users (see the current state below). An advisory nobody can explain is a finding, whatever the tool says.
- **The gate is severity-based (`--audit-level=moderate`) but the _policy_ is not.** The flag exists so the command exits non-zero on anything that matters in production; it is not a statement that dev-only highs are acceptable and dev-only moderates are not.

_(This paragraph previously read "dev-only **moderate** advisories are tolerated", which never matched practice — the tree has carried tolerated dev-only highs continuously. Corrected 2026-08-04.)_

**Current production state** (re-measured 2026-12-26): **zero vulnerabilities** on the enforced gate (`--omit=dev`), under both npm 11 and CI's npm 10. On 2026-12-22 six `domutils` advisories failed it, and a flat `css-select` override above `svgo`'s declared major cleared them the same day (history below). On 2026-12-02 advisories against `cross-spawn`, `glob` and `tar` failed it. A lockfile bump, a retired-and-advanced pair of `glob` overrides and a new scoped `tar` override cleared them the same day (history below). On 2026-11-16 two `astro` advisories failed it, and the in-range `astro` `7.4.7` bump (#585) cleared them the next day (history below). On 2026-11-02 the `glob` and `minimatch` advisories were cleared by two scoped overrides (history below). On 2026-10-24 two more chains reached production and were cleared by scoped overrides — `undici` under `miniflare` and `zod` under `@vercel/cli-config` (history below). The `miniflare` one was retired on 2026-11-17, when `miniflare` began pinning the patched `undici` itself. On 2026-10-22 five advisories against `vite` `8.0.0`–`8.1.5` (two Vite dev-server flaws, three in its bundled `launch-editor`) failed the gate through `astro → vite@8.1.5`. `8.1.6` is inside `astro`'s `^8.0.13` range, so it was taken as a lockfile-only bump (no override). The previous re-measure, 2026-10-13, followed `agents` and its subtree leaving the lockfile and the removal of the `@modelcontextprotocol/client` / `@modelcontextprotocol/sdk` overrides.

The **full tree, dev included, carries 4 high entries in one tolerated chain**, re-measured 2026-12-26:

- **`stylelint-config-html → postcss-html → htmlparser2 → domutils`: tolerated since 2026-12-22.** The six `domutils` advisories of 2026-12-22 (vulnerable `<=4.0.2`) hit the root `domutils@3.2.2`, which after the `css-select` override (entry below) only `htmlparser2@9.1.0` uses; it is flagged `dev`. 4 entries with the dependents counted. No in-range fix: `postcss-html` `2.0.1`, the newest, declares `htmlparser2` `^9.1.0`, and `htmlparser2` 9 declares `domutils` `^3`. **Why it cannot reach users:** `postcss-html` is stylelint's parser for `<style>` blocks in `.astro` files, a lint-time CLI on developer machines and in CI; nothing it parses comes from a visitor. Revisit when `postcss-html` takes `htmlparser2` 12 (which declares `domutils` `^4.0.2`).

- **`mcp-server → wrangler → miniflare → ws`: cleared 2026-12-26.** The dev-dependencies group's `wrangler` `4.166.0 → 4.177.0` brought `miniflare@5.20261217.1`, which pins `ws` `8.23.1`, inside the fixed range; `npm audit` no longer lists the chain. The entry as it stood while tolerated: `GHSA-37g9-w4hg-h9qr` (published 2026-12-01; memory exhaustion through unbounded automatic pong responses, vulnerable `8.0.0`–`8.22.x`, fixed `8.23.0`) hits `mcp-server/node_modules/ws@8.21.0`; `miniflare` and `wrangler` are listed as depending on it. `miniflare` pins `"ws": "8.21.0"` exactly, in the locked `5.20261119.0-beta` and in the newest beta (`5.20261129.0-beta`, carried by `wrangler` `4.170.0`), so no in-range fix exists, and `npm audit fix --force` offers a downgrade to `wrangler` 3. **Why it cannot reach users:** miniflare is the local Worker simulator behind `wrangler dev` and the `unstable_dev` suites; the deployed Worker runs on Cloudflare's runtime, and the root `ws@8.23.0` (an optional peer of `@vercel/functions`, installed for `puppeteer-core`) is already patched. The copy is flagged `dev`, so it does not touch the production gate (see the flag note below). Revisit when a `miniflare` release pins `ws >=8.23.0`; a scoped override, as for `undici` on 2026-10-24, is the remedy only if the chain turns `devOptional` again and fails the gate.

On 2026-11-17 (PR #601) the full tree carried zero entries. That morning it had carried 11, 4 high and 7 moderate, in two chains, and every one had an in-range fix:

- **`@lhci/cli` highs: cleared 2026-11-17.** The last four entries were `basic-ftp@5.3.1` through `proxy-agent → pac-proxy-agent → get-uri@8.0.1`: `GHSA-c475-qrg2-pj4r` (published 2026-10-01) plus `GHSA-5pm8-86m8-9m6r` and `GHSA-r4jh-29pc-gfqr` (both 2026-11-12), vulnerable up to `6.2.3`. An in-range lockfile bump to `proxy-agent@8.0.3` brought `get-uri@8.0.2`, which declares `basic-ftp` `^6.2.4` and resolves `6.2.6`. The other two chains this entry carried, `extract-zip`'s symlink path traversals and `zod` 3.x under `chromium-bidi`, left with the `@lhci/cli` `0.15.1 → 0.16.1` bump in the same PR: its `lighthouse` 13 and `puppeteer-core` 25 no longer ship `extract-zip` or a nested `zod`. The same bump retired the lhci override (struck below).

  Earlier lhci findings went the same way. `sprintf-js@1.0.3` (`GHSA-hp3w-g68c-fv3c`, through `@lhci/utils → js-yaml@3 → argparse`) dropped out when GitHub **withdrew** the advisory on 2026-10-22; the package is still in the tree. `ip-address@10.7.3` (`GHSA-rxp7-6hxx-x8q5`, quadratic zone-identifier matching, published 2026-10-22, through `proxy-agent → socks-proxy-agent → socks`) was fixed on 2026-10-23 by removing the repo's own `ip-address` override, which had been pinning the vulnerable version (see the struck override entry below). On 2026-10-24 `body-parser` `GHSA-27r3-jxmh-p828` (trailing bytes after a body, through lhci's `express@4`, which declares `~1.20.5`) was cleared the same way `compression` was: an in-range lockfile bump, `1.20.6 → 1.20.9`.

  `compression`'s `GHSA-vc2v-76pw-4v95` (high, through lhci's `express@4` server) appeared on the same date, but `1.8.2` is in range for lhci's `^1.7.4`, so it was taken as a lockfile bump on 2026-10-09 and is no longer a finding.

- **`minimatch` `GHSA-g3hv-75wg-m249`: cleared 2026-11-17.** The last copy in range was `typescript-eslint`'s `minimatch@10.2.6`; the in-range `typescript-eslint` `8.72.2 → 8.73.0` lockfile bump moved it to `11.0.9`. ESLint was already on `11.0.8`. `@lhci/cli → chrome-launcher → rimraf@3 → glob@7 → minimatch@3.1.5` is still in the tree but out of range, because GitHub narrowed the advisory to `>=7.0.0` on 2026-11-04.
- **`stylelint`: cleared 2026-10-24.** Its 8 entries were one advisory, `braces` `GHSA-vfj7-8cjw-p6xm` (through `fast-glob` / `globby` → `micromatch`), which GitHub **withdrew** on 2026-10-23. `braces@3.0.3` is still in the tree.
- **`fast-uri` (ajv): cleared 2026-10-24.** `GHSA-w74x-v6f9-j3xg` and three siblings, published 2026-10-23, struck `<3.1.9` — the version the repo's override pinned. The override advanced to `3.1.9` (entry below).
- **`vitest`: cleared 2026-10-23.** `GHSA-p458-7748-mcp3` (`server.fs.deny` misapplied, so files such as `.env` could be served) hit `vitest`, `@vitest/ui` and `@vitest/coverage-v8` `5.0.3`, 3 moderate entries. The Dependabot dev-dependencies group (PR #575) took all three to the in-range patch `5.0.5` the same day.
- **`wrangler → miniflare → undici`: cleared 2026-10-12.** The chain carried 3 entries (ten `undici` advisories) while `miniflare@5.20260921.0-alpha` pinned `undici` to exactly `7.29.0`. The `wrangler` `4.136.1 → 4.148.0` bump in PR #557 brought `miniflare@5.20261006.0-alpha`, which ships `undici@7.29.1`; `npm audit` no longer lists the chain.

  **One thing changed with that bump, and it matters for the gate.** `wrangler`, `miniflare`, `workerd` and `@cloudflare/workers-types` are now hoisted to the root and flagged `devOptional` rather than `dev`, because the hoisted copies satisfy optional peers of the production package `@sentry/cloudflare`. `npm ls wrangler --omit=dev` lists them. So a future `miniflare` or `undici` advisory may fail the production gate (`--omit=dev`) instead of landing here as a tolerated dev-only entry. The reachability argument is unchanged — miniflare is the local Worker simulator, used by `wrangler dev` and the `unstable_dev` suites; the deployed Worker runs on Cloudflare's runtime — but the remedy would then be a lockfile bump or an override, not a note in this list. The same flag flip happened once before (#438 / #449, in the history below): it follows npm's hoisting, not anything this repo configures.

  **It flipped back with #604** (the dev-dependencies group, commit `cd65474d`, merged 2026-11-27; its `wrangler` `4.162.0 → 4.166.0`): `wrangler`, `miniflare` and `workerd` now sit under `mcp-server/node_modules` and are flagged `dev`; only `@cloudflare/workers-types` remains hoisted as `devOptional`. Re-measured 2026-12-02 from the lockfile. That is why the 2026-12-01 `ws` advisory above lands as a tolerated dev-only entry rather than failing the gate. Expect it to flip again on some future resolution; check the flags before deciding which list a `miniflare` advisory belongs in.

  **It flipped again on 2026-12-26** (the dev-dependencies group that replaced Dependabot #643; its `wrangler` `4.166.0 → 4.177.0`). `wrangler`, `miniflare`, `workerd`, `@cloudflare/workers-types` and the root `ws` are hoisted again and flagged `devOptional`, and `npm ls wrangler --omit=dev` lists `wrangler` under `@sentry/cloudflare`. Re-measured from the lockfile that day. So the 2026-10-12 warning above applies again: a `miniflare`, `ws` or `undici` advisory in this subtree now fails the production gate, and the remedy is a lockfile bump or a scoped override, not an entry in the tolerated list. The `wrangler` copies of `undici` (`8.13.1`, nested under `miniflare`, `wrangler` and `@cloudflare/workers-utils`) and `miniflare`'s nested `ws@8.23.1` are all `devOptional`. **So is `vitest`'s subtree** (`vitest`, `@vitest/mocker`, `@vitest/spy`, `chai` and its helpers, `tinybench`, `std-env`, `why-is-node-running`): `wrangler`'s `@cloudflare/workers-utils` declares `vitest` as an optional peer, and `npm ls vitest --omit=dev` lists it through `@sentry/cloudflare → wrangler`. A future `vitest` advisory, like the 2026-10-23 one above, would now fail the production gate instead of landing in the tolerated list.

`@sentry/cli`'s separate `undici` node also fell into a new range (`<6.28.1`). It was bumped `6.28.0 → 6.29.0` on 2026-10-05, in range for `^6.22.0`, so it is clean again. It fell again on 2026-10-23 (`GHSA-4qv8-2p9j-2685`, `GHSA-xjj6-f33q-929c`, `<6.29.1`) and was bumped `6.29.0 → 6.29.1` on 2026-10-24, in the same range.

The `wrangler → miniflare → undici` chain this section tracked from 2026-08-04 was **cleared, and stayed clear when wrangler was unpinned**, until the 2026-10 `undici` advisories reopened it; `wrangler` `4.148.0` cleared it again on 2026-10-12 (above). The history matters because it shows the clearance was never wrangler-version-specific. It first cleared 2026-08-21 at the exact `4.121.0` the Dependabot batch landed on; BL-137 lifted that pin on 2026-08-22 and re-measured at `^4.125.0`, which was still outside the vulnerable range at the time. That re-measurement is what allowed the pin to go. Verified with `npm audit --json`.

**Check the `via` field, not the node paths.** Most entries are hoisted to the root, where their paths no longer name the chain that reached them. For example, when the tree carried twelve lhci entries (until 2026-11-17), only two sat under `node_modules/@lhci/` (`@lhci/cli` and `@lhci/utils`); the rest, such as `node_modules/lighthouse`, `node_modules/extract-zip` and `node_modules/basic-ftp`, sat at the root. Likewise `node_modules/chromium-bidi/node_modules/zod` did not say "lhci". `via` is what traces each entry back to the direct dependencies that reach it, of which there can be several: the `minimatch` entry reached both ESLint and `@lhci/cli`.

> **Superseded 2026-08-22 (BL-137).** This blockquote used to read "Do not merge [#419](https://github.com/Global-Strategic-Technologies/gst-website/pull/419), or any Dependabot PR raising `wrangler` past `4.121.0`", because such a PR would drag `@cloudflare/workers-types` into the range the held pins excluded. **That instruction is now wrong in both halves**: the pins are lifted, wrangler is on `^4.125.0`, and `workers-types` global shadowing no longer breaks anything (see [ADR-0020](../adr/0020-workers-types-global-shadowing-immunity.md)). Wrangler Dependabot PRs are ordinary reviews again.

_(This paragraph read "3 dev-only advisories … all one chain" from 2026-08-04 until 2026-08-17, when it was measured again and found to be describing a third of the tree; it then read "9 … in two chains" until 2026-08-21, when the wrangler chain cleared. Re-measured 2026-08-22 on the unpinned wrangler: still 6, still one chain; and again 2026-09-03 on wrangler `4.127.1`: still 6, still the one `extract-zip` chain. On 2026-10-05 it was found reading "6 … in one chain" against a real 22 in three chains: new `basic-ftp`, `braces` and `undici` advisories had landed unmeasured. On 2026-10-09 it read 22 against a real 26; the `compression` bump took that to 25. On 2026-10-12 the `wrangler` `4.148.0` bump cleared the `undici` chain, leaving 22. Re-measured 2026-10-13 after `agents` left the tree: still 22, the same two chains. On 2026-10-23 it read 22 against a real 23: a new `vitest` chain had landed and a new `ip-address` advisory had struck the version the repo's own override pinned, while the `sprintf-js` advisory had been withdrawn. Removing the override took it to 21, and the `vitest` `5.0.5` bump (#575) to 18, the same two chains. On 2026-10-24 it read 18 against a real 16: `braces` had been withdrawn (the `stylelint` chain gone) and four new chains had landed — `fast-uri` under the repo's own override, `body-parser`, `@sentry/cli`'s `undici`, and `zod` under `chromium-bidi`. Three were fixed in range, leaving 12, all `@lhci/cli`. On 2026-11-02 it read 12 against a real 36 (24 moderate, 12 high): `glob` and `minimatch` had landed, the latter through ESLint as well, and `qs` under the repo's own override. The overrides that day took it to 28. On 2026-11-17 it read 28 against a real 11 (4 high, 7 moderate), measured on PR #601's tree: `@lhci/cli` `0.16.1` had dropped the `extract-zip` and `zod` chains, GitHub had narrowed the `minimatch` advisory, and two new `basic-ftp` advisories had landed. In-range lockfile bumps in the same PR took it to 0. On 2026-12-02 it read 0 against a real 3 high: the `ws` advisory of 2026-12-01 had landed under `miniflare`'s exact pin. Re-measured 2026-12-10: 7 (3 high, 4 moderate) in two chains, `ws` under `wrangler → miniflare` and `GHSA-c6wh-w8c3-cv3g` on `rimraf`'s nested `glob@7.2.3` under `@lhci/cli → chrome-launcher`. On 2026-12-22 it read 3 against a real 7 high in two chains: the `glob@7` chain had cleared, and the `domutils` advisories of that day left a dev-only copy under `postcss-html` once the `css-select` override cleared the production one. On 2026-12-26 it read 7 against a real 4 high in one chain: the `wrangler` `4.177.0` bump cleared the `ws` chain. Dev-only advisories fail nothing, so this paragraph only ever matches reality when someone re-measures it — do that before citing it.)_

History, most recent first:

- **2026-12-22** — red on `master` after six `domutils` advisories were published that day (`GHSA-42h4-gpjh-8xhf`, `GHSA-qx47-vpjg-465w`, `GHSA-f3vc-4w2g-4762`, `GHSA-5pwf-qwq7-cwxj`, `GHSA-pvqx-4ghw-x6gp`, `GHSA-67qx-9g9r-35qr`; high; CPU and stack exhaustion on deeply nested documents; vulnerable `>=1.3.0 <=4.0.2`, fixed `4.1.0`). They reach production through `astro → svgo@4.1.0 → css-select@6.0.0 → domutils@3.2.2`, 5 entries with the dependents counted. No in-range fix exists: `svgo` `4.1.0`, the newest, declares `css-select` `^6.0.0`, and `css-select` 6 declares `domutils` `^3`. npm's only offer was a downgrade to `astro@5`. Cleared with a flat override to `css-select@7.0.0` (entry below), **above `svgo`'s declared major**; it declares `domutils` `^4.0.2`, which resolves `4.1.2`.
  - **Tested, not assumed.** The 7.0.0 breaks are ESM-only packaging, removed deprecated exports (`_compileToken`, the `aliases`/`filters`/`pseudos` re-exports, the `./package.json` subpath) and `:enabled` matching form elements only ([release notes](https://github.com/fb55/css-select/releases/tag/v7.0.0)). `svgo` imports only `is`, `selectAll` and `selectOne` (`lib/xast.js`), with its own adapter, as ESM. A probe running `svgo`'s `optimize` with `inlineStyles`, `removeAttributesBySelector` and `removeElementsByAttr`, each of which goes through `css-select`, produced the expected output on 7.0.0. `npm run build`, `astro check`, both lints, `test:run` (2983 tests) and `npx -y npm@10 ci --dry-run` passed. `overrides-honoured.test.ts` fails when the lockfile's `css-select` is set back to `6.0.0` (verified by mutation).
  - **Reachability is nil today.** Astro loads `svgo` only from `svgoOptimizer()` (`astro/dist/assets/svg/svgo.js`, a lazy `import('svgo')`), and `astro.config.mjs` configures no SVG optimizer. The override exists because the gate is the policy, not because a request can reach the code.
  - `postcss-html → htmlparser2@9.1.0` still holds `domutils@3.2.2`. It is dev-only (stylelint's `.astro` parser), so it is tolerated and does not touch the gate.

  The production audit is back to 0.
- **2026-12-10** — red on `master` and on every lockfile PR after two sets of advisories landed. The tree at `8a413b82`, the merge of #621, fails identically: 6 entries, 5 moderate and 1 low. Both chains are build-time packages:
  - `css-what@7.0.0` (`GHSA-4x64-245j-54h4`, `GHSA-2xp8-p559-r942`, `GHSA-9j36-46c5-8qff`, published 2026-12-10; vulnerable `<8.1.0`) under `astro → svgo@4.1.0`, both directly and through `css-select@6.0.0`. It accounts for 5 entries, the dependents being counted as well. No in-range fix exists: `svgo` `4.1.0`, the newest, and `css-select` `6.0.0` declare `css-what` `^7.0.0`, and there is no patched 7.x. npm's only offer was a downgrade to `astro@5`. Cleared with a flat override to `8.1.0` (entry below), **above the declared major**. The 8.0.0 break is ESM-only packaging, nothing else ([release notes](https://github.com/fb55/css-what/releases/tag/v8.0.0)). `astro` reaches it through `svgo`'s and `css-select`'s ESM builds, and their CommonJS builds `require()` it, which Node `>=22.12` (the repo's `engines` floor) supports for ESM. A probe running `svgo`'s `optimize` through both its `import` and `require` entries, with a `<style>` selector that sends `css-select` through `css-what`, passed on `8.1.0`. So did `npm run build` and `npx -y npm@10 ci --dry-run`.
  - `minimatch@11.0.9` (`GHSA-3924-r96c-gp9w`, published 2026-12-04; vulnerable `11.0.6`–`11.0.9`). `npm update minimatch` took it to `11.0.12`, in range, with no override.

  The production audit is back to 0.
- **2026-12-02** — red on `master` and on every open lockfile PR from the first push after the advisories landed (the merge of #611, a `chart.js` / `@upstash/*` patch group). #611 did not cause it: the tree before that merge (`14fd9750`) fails identically, and the 2026-11-30 scheduled run was the last green one. All three chains are build-time packages under `@astrojs/vercel`, and the advisories were published 2026-12-01 and 2026-12-02 against versions already in the tree:
  - `cross-spawn@7.0.6` (`GHSA-ghv9-86vm-4v8m`, critical: command injection when spawning batch files on Windows; vulnerable `>=7.0.0 <7.1.0`), via `@vercel/functions → @vercel/oidc → @vercel/cli-exec → execa@5.1.1`. `7.1.2` is inside execa's `^7.0.3`, so it was a lockfile bump; `npm update cross-spawn --package-lock-only` took it without an entry edit.
  - `glob@14.0.3` (`GHSA-qxr8-q827-836c`, moderate: `ignore` patterns skip the `braceExpandMax` limit; vulnerable `13.0.5`–`14.0.5`). **The repo's own overrides held it there.** The `@vercel/nft` half had met its exit condition, because the locked `@vercel/nft@1.11.10` declares `^14.0.6`, so that half came out. The `@sentry/bundler-plugins` half advanced to `14.0.7`, because both copies of that package (`11.14.0` under the SDK-held `@sentry/astro`, and `11.15.0`, dev) still declare `^14.0.3`, which admits `14.0.4` and `14.0.5`. Both consumers now share one hoisted `glob@14.0.7`. Its `minimatch` `^11.0.5` dedupes onto the root `minimatch@11.0.9`, so the nested `glob/node_modules/minimatch` entry is gone and the root copy lost its `dev` flag.
  - `tar@7.5.23` (20 advisories when re-counted 2026-12-03, 19 high and 1 moderate, most of them symlink-containment escapes and PAX header injection; published 2026-12-01 onward, so the count grew during the day: 18 at the first measurement, 19 in the CI log. Every range ends at or below `<8.0.2`; one ends at `<7.5.24`), via `@vercel/nft → @mapbox/node-pre-gyp@2.0.3`, which declares `^7.4.0`. No 7.x release fixes them, and node-pre-gyp `2.0.3` is the latest (`2.0.4-pre.0` keeps `^7.4.0`). Cleared with a new **scoped override above the declared major**, `tar@8.0.2` (entry below). tar 8 dropped its own dependencies, so `@isaacs/fs-minipass`, `chownr`, `minizlib` and `yallist` left the lockfile.

  **The tar override was tested, not assumed.** tar 8 is a new API (promises and web streams; no callbacks, Node streams or `sync` option), so node-pre-gyp's `install`, `package` and `testpackage` commands, its only `require('tar')` sites, would break under it. Nothing here runs them. `@vercel/nft` uses only node-pre-gyp's `find` (a lazy getter that loads `pre-binding.js`) and its `versioning` and `napi` helpers, and no lockfile package has an install script that invokes node-pre-gyp. A probe that loads `@vercel/nft`, its `analyze.js` and binary locators, and node-pre-gyp's `find`, and that spreads node-pre-gyp's exports the way `analyze.js` does, found no `tar` module in `require.cache`. Loading `install.js` in the same script does put tar there, so the probe can see a load when one happens. On clean installs of master and of this change, `npm run build` passed, and the traced server functions held the same 273 files. The only differences were the content-hash suffixes of four Astro chunk names, and neither trace contains `tar`. On the clean install, `astro check`, both lints, the `mcp-server` typecheck, `test:mcp` (3121 tests) and `test:docs` passed. `test:run` gave the same result as master's clean install, 2974 of 2977. On both trees, the misses were 5000ms timeouts in the stylelint mutation tests under full-suite load, and those files pass on their own. 8.0.2 rather than 8.0.5, the latest at the time, because 8.0.5 had been out for hours (the same reasoning that kept the Sentry pins off a 15-minute-old release; see § SDK version pins).

  The same re-measure found the full tree at 3 dev-only highs from a new `ws` advisory under `miniflare`'s exact pin. They are tolerated, and the chain is named above. It also found that `wrangler` and `miniflare` had moved back to `dev` flags with #604 (the flag note above).
- **2026-11-17 (PR #601)** — not a red gate: the Dependabot dev-dependencies group, which bumped `@lhci/cli` `0.15.1 → 0.16.1` among 18 packages, failed the required suite because `overrides-honoured.test.ts` reported `tmp under @lhci/cli: not in the lockfile`. lhci 0.16.1 no longer depends on `tmp` and declares `uuid` `^14.0.3`, so the `@lhci/cli` override came out on its own exit condition (struck below). `uuid` re-resolved `11.1.1 → 14.0.3`, and lhci is its only consumer; `npx lhci healthcheck` passed. The PR's `wrangler` `4.162.0` met two more exit conditions: its `miniflare@5.20261113.0-beta` pins `sharp@0.35.5` and `undici@7.30.1` itself, so the `sharp` and `miniflare → undici` overrides came out too, with no installed version moving. The same PR took `npm audit fix --package-lock-only`, every change dev-only and inside its consumer's declared range (`typescript-eslint` `8.73.0`; `proxy-agent` `8.0.3`, `pac-proxy-agent` `9.1.1`, `get-uri` `8.0.2`, `basic-ftp` `6.2.6`, and with them `pac-resolver` `9.0.2`, `degenerator` `7.0.2` and `quickjs-wasi` `2.2.0 → 3.7.0`, whose consumers all declare `^3.0.0`), which took the full tree from 11 entries to 0. The `qs` entry was re-measured against the PR's `express@4.22.3` and kept (entry below).
- **2026-11-16** — the Monday scheduled run went red on `master` and on both open lockfile PRs (#600, #601). Two `astro` advisories were published 2026-11-13: `GHSA-r3h5-4585-7x3w` (medium: the image endpoint can read files from a case-variant sibling of the output directory on case-sensitive filesystems; `astro` `>=5.14.3 <=7.4.6`, and `@astrojs/node`, which this repo does not use) and `GHSA-mh32-jxcr-mh9f` (low: XSS through attribute injection in dynamic tag names, `<=7.4.4`). `7.4.7` fixes both and is inside the declared `^7.3.5`; Dependabot PR #585 (`7.3.5 → 7.4.7`, open since 2026-10-26) carried it and was merged 2026-11-17. No override. #600 and #601 failed the audit only because they carried master's lockfile.
- **2026-11-02** — the Monday scheduled run went red on `master` and on every open lockfile PR. Two advisories published 2026-10-30 reached production through build-time packages: `glob@13.0.6` (`GHSA-3g3m-2fjr-6pw4`, `AbortSignal` cancellation bypass, vulnerable `9.0.0–14.0.1`) and `minimatch@10.2.6` (`GHSA-g3hv-75wg-m249`, vulnerable `<11.0.1`), under `@vercel/nft` (`@astrojs/vercel`) and `@sentry/bundler-plugins` (`@sentry/astro`, `@sentry/node`). Seven entries, all moderate. No in-range fix exists: the newest `@vercel/nft` declares `glob` `^13.0.0` and the newest `@sentry/bundler-plugins` `^13.0.6`, and `npm audit fix --force` offers a downgrade of each adapter across majors. Cleared with two **scoped** overrides to `glob@14.0.3`, which needs `minimatch` `^11.0.2`, so both fixes arrive together.

  **These overrides leave the declared major**, as lhci's `uuid` override then did, so they were tested rather than assumed. Both packages call only `glob()`, with options 14 still accepts. On the same inputs, the installs with `glob` 13 and 14 gave the same result: `@vercel/nft` traced the same 335 files from the built server entry and a fixture that drives its wildcard path, and `glob()` returned the same 133 matches. A production build, both test suites and a clean `npm ci` passed. **That build did not exercise Sentry's plugin**, which `astro.config.mjs` loads only when `SENTRY_AUTH_TOKEN` is set. Its `globFiles` was called directly instead, in both its ESM and CJS builds, so source map upload is first exercised by the production deploy that carries this change. The same pass advanced the `qs` override to `6.17.1` (entry below), because the override itself pinned a version `GHSA-6pq8-jhm2-2vcw` covers.

- **2026-10-24** — the gate went red again, a day after the `vite` fix, from advisories published 2026-10-23 against versions that **upstream still pins exactly**, so no in-range bump existed and neither did a newer release:
  - `undici@7.29.1` (`GHSA-4qv8-2p9j-2685`, `GHSA-f72v-6w45-q472`, `GHSA-xjj6-f33q-929c`; vulnerable `<7.30.1`) under `miniflare`, which pins `"undici": "7.29.1"`; `wrangler` and `miniflare` inherit the finding. This is the case the `wrangler → miniflare → undici` entry above predicted: the hoisted copies are `devOptional` (optional peers of `@sentry/cloudflare`), so the advisory failed the **production** gate.
  - `zod@4.1.11` (`GHSA-mrhx-c7xc-m3w5`, vulnerable `<4.6.6`) under `@vercel/cli-config`, which pins `"zod": "4.1.11"`; `@vercel/oidc`, `@vercel/functions` and `@astrojs/vercel` inherit it.

  Cleared with two **scoped** overrides (entries below), both inside the pinned major. The `zod` one let the copy dedupe onto the root `zod@4.6.7`. **The `undici` one needed the lock entry written by hand** (`node_modules/miniflare/node_modules/undici` → `7.30.1`): with a root `undici@8.12.3` present, npm 11 drops the nested entry on `--package-lock-only` instead of writing the override, and `npm update undici` writes it back as `7.29.1`. The hand-set entry matches, byte for byte, what a from-scratch `--package-lock-only` resolution writes (version, resolved, integrity, flags); only npm's incremental path fails to write it. Once written, a real `npm install` and later `--package-lock-only` runs keep it, and `overrides-honoured.test.ts` fails if it reverts (`7.29.1` put back) **or is dropped** (the parent would resolve the root `undici@8`; the guard now also requires the governed copy to share the override's major). Both were verified by mutation. `npm ls undici` still prints `invalid` for it — npm's reporting does not recognise this override — while `npm ci` installs 7.30.1; nothing in CI runs `npm ls`. `test:mcp`, whose Worker suites run on `miniflare`, passed on the new `undici`.
- **2026-10-23** — the gate went red on `master` and on every lockfile PR. Five advisories published 2026-10-22 against `vite` `>=8.0.0 <=8.1.5` reached production through `astro → vite@8.1.5`: `GHSA-9jrq-w75r-8gcw` (cross-origin script execution through custom middleware), `GHSA-rq7h-c2jc-7f22` (`server.fs.allow` bypass), and three in the bundled `launch-editor` (`GHSA-698v-4r3x-3vcv`, `GHSA-r825-w8mm-5pxw`, `GHSA-587h-7wmj-h5pm`). This was fleet-wide drift, not introduced by a PR. It was cleared with a **lockfile-only** bump to `vite@8.1.6`, inside `astro`'s `^8.0.13` range, deliberately not floating to `8.3.x`. In the same change the `ip-address` override was **removed** (struck below), because it pinned the version a new dev-only advisory struck.
- **2026-10-13** — not a red gate: a removal. `@gst/mcp-server` 0.69.0 dropped Cloudflare's `agents` package and calls the MCP SDK's `createMcpHandler` directly ([ADR-0045](../adr/0045-mcp-served-by-the-sdk-handler-agents-removed.md)), superseding Dependabot PR #535. `agents` pinned `@modelcontextprotocol/server`, `client` and `sdk` as **exact** peers, which is what made the 2026-10-09 `client` / `sdk` overrides necessary and what made #535 install two SDK copies. With it gone:
  - **Overrides removed**: `@modelcontextprotocol/sdk` (the package is no longer in the tree) and `@modelcontextprotocol/client` (its one remaining consumer is `mcp-server`'s exact `2.3.1` devDependency). See the struck entry below.
  - **Overrides kept, consumers re-measured**: `fast-uri`, `qs` and `ip-address`. Each is now reached only through dev tooling and is flagged `dev` in the lockfile; the `@modelcontextprotocol/sdk` consumers their entries named are gone. Entries below are corrected to the measured tree.
  - **Lockfile**: 109 packages removed, none added. The only version changes are `@modelcontextprotocol/server` and `@modelcontextprotocol/core`, `2.0.0 → 2.3.1`, leaving a single `core` shared by the server and the client. Gone with `agents`: the SDK-v1 subtree (`@modelcontextprotocol/sdk`, `express@5` and `router`, `hono`, `@hono/node-server`, `express-rate-limit`, `ajv-formats`, `cors`, `zod-to-json-schema`) and `agents`' own (`mimetext`, `partysocket`, `capnweb`, `cron-schedule`, `postal-mime`, a babel subtree).

  Measured on the resulting tree: `npm audit --omit=dev` → 0; `npm audit` → 22 (19 high, 3 moderate), the same two dev chains as 2026-10-12; `npm ls --all` → one `invalid`, the `sharp` override against `miniflare`'s declared `0.35.4`, as on master.
- **2026-10-09** — red on master since 2026-10-06 with **7 production advisories** (1 critical, 5 high, 1 moderate), found while fixing Dependabot PR #531, which carries the fix; every open Dependabot PR failed the audit job for the same reason. All were published against versions already in the tree:
  - `proxy-addr@2.0.7`: IP spoofing through an IPv4-mapped IPv6 trust subnet, `GHSA-jqcg-44mw-7w3h`, critical, vulnerable `<2.0.8`. Lockfile bump to `2.0.8`.
  - `smol-toml@1.8.0`: quadratic-time `parse()`, `GHSA-r4xh-jqrq-34v2`, via `astro` and `@astrojs/internal-helpers`. Lockfile bump to `1.9.1`.
  - `source-map-js@1.2.1`: event-loop DoS through indexed source-map section offsets, `GHSA-68fv-2mgg-jv7q`, vulnerable `<1.2.2`. Lockfile bump to `1.2.2`.
  - `sharp@0.35.4`: the librsvg advisory `GHSA-wq5f-xc86-pv6w`, vulnerable `<0.35.5`. **New `sharp` override** — see the entry below for why a lockfile bump could not reach it.
  - `@modelcontextprotocol/client@2.0.0` and `@modelcontextprotocol/sdk@1.30.0`: one advisory, `GHSA-6qxp-vccf-f47h`, in which the OAuth client could send credentials to an authorization server chosen by the MCP server. **New overrides** — `agents` pins both exactly; see the entry below.

  The `sdk` entry hit the 2026-10-05 lockfile lesson again: with the override in place npm kept the existing `1.30.0` lock entry and reported it `invalid`, so that one entry's `version`/`resolved`/`integrity` was pointed at the published `1.32.1` and npm re-validated it. Verified with `npm audit --omit=dev` (0), `npm ls --all` (no `invalid`), a clean `npm ci`, and the full validation for both workspaces including `test:mcp`. The lockfile diff changes only the seven flagged packages, `sharp`'s platform binaries and a nested `@modelcontextprotocol/core@2.3.1` under the client; `agents`, `@modelcontextprotocol/server` and its `core@2.0.0` did not move.
- **2026-10-05** — red on master with **4 production advisories** (2 high, 2 moderate), found while reviewing Dependabot PRs: every one of them failed only the audit job, and so did master. All were published against versions already in the tree. Fixes:
  - `fast-uri@3.1.7`: percent-encoded host-case normalization, `GHSA-hrr3-gc8f-f4qj`, vulnerable `<3.1.8`. Override advanced to `3.1.8`.
  - `ip-address@10.3.1`: four advisories, the link-local, NAT64 and cross-family subnet bypasses plus an unbounded parse diagnostic, vulnerable up to `10.7.0`. Override advanced to `10.7.3`.
  - `http-cache-semantics@4.2.0`: cross-user disclosure through `max-stale`, `GHSA-ch52-4w7c-c8xp`, via `astro` (`^4.2.0`). Lockfile bump to `4.3.0`.
  - `brace-expansion@5.0.9`: three DoS advisories, vulnerable `<5.0.12`, via `minimatch@10` (`^5.0.8`). Lockfile bump to `5.0.12`.

  No new override was needed: all four fixes are in range. **One new lockfile lesson.** `npm update brace-expansion --package-lock-only`, `npm audit fix --package-lock-only` and `npm update minimatch --package-lock-only` all left the hoisted `5.0.9` in place, because npm keeps an existing lock entry while it still satisfies the range. Those calls only moved the dev-only nested `1.1.x` copy and `minimatch` itself, which are harmless patch bumps that stay in the diff. What worked was pointing that single entry's `version`/`resolved`/`integrity` at the registry's published `5.0.12` values, then running `npm install --package-lock-only` so npm re-validated the tree and kept it. That is an *edit*, not the hand-*deletion* the lockfile caution below forbids. Verified with `npm audit --omit=dev` (0) and a full validation pass on a clean install in a throwaway worktree. The same pass re-measured the dev tree, which had silently grown to 22 entries (see above). It took the one free in-range fix, `@sentry/cli`'s `undici` `6.28.0 → 6.29.0`.
- **2026-09-04 (#447)** — follow-on to the entry below, merged after it: the same override fix had been prepared on a second branch, and the review of that branch asked for something the required suite would catch, so it added the overrides guard (`tests/integration/overrides-honoured.test.ts`). The guard's first run retired three entries the tree had already resolved past (`hono`, `@hono/node-server`, the SDK-scoped `express-rate-limit`); the audit stayed at zero and no installed version changed (guard authored and entries removed 2026-09-03; merged the next day). The branch also carried the eighteen wrangler-subtree `devOptional` normalisations a plain `npm install` had been rewriting since #438, but #449 landed the same flips first, so the merged PR changes no lockfile line.
- **2026-09-04** — red on master since 2026-09-03 (three runs) with **4 production advisories** (1 high, 3 moderate), all published against already-pinned versions in the `agents → @modelcontextprotocol/sdk` tree: `fast-uri@3.1.5` (four host-confusion / SSRF advisories via URI normalization, `GHSA-5jgf-p345-68v8`, `GHSA-f65p-4m7j-42xc`, `GHSA-fph4-wmhf-6fwf`, `GHSA-jqff-g426-hqxp`; vulnerable `3.0.0–3.1.5`, so the override that closed the August advisory was itself the flagged version) and `qs@6.15.3` (array-limit bypass `GHSA-x5fp-wj9c-mxmx` + isBuffer DoS `GHSA-4mjr-xmp4-gh2g`; vulnerable `2.2.5–6.15.3`), the latter also surfacing `body-parser` and `express` as depends-on-vulnerable findings. Cleared by advancing the `fast-uri` override to `3.1.7` and adding a flat `qs: 6.16.0` override; both in range, lockfile diff exactly the two entries, `test:run` and `test:mcp` green on the bumped tree. Found because the branch it was fixed on happened to touch the lockfile (the audit workflow's push trigger) — the BL-136 observation stands: nothing reports a red audit on master (BL-136 was closed won't-fix on 2026-09-15, so this is accepted rather than pending).
- **2026-08-17** — the gate had been red on master and on every branch since ~2026-08-14 with **2 production highs**, both transitive, both with a published in-range patch: `js-yaml` 4.3.0 → 4.3.1 (`GHSA-5p4m-2wfm-xmqj`, quadratic CPU in `!!omap` resolution; via `astro` and `@astrojs/internal-helpers`) and `nanoid` 3.3.16 → 3.3.18 (`GHSA-2v37-7h3g-55p8`, custom generators loop forever at size 0; via `vite → postcss`). Cleared by `npm update js-yaml nanoid --package-lock-only` — no override, no `package.json` change, nine lockfile lines. The same update carried the v3-legacy `js-yaml` 3.15.0 → 3.15.1 under `@lhci/utils`, which independently cleared the dev-tree copy. **Nothing in the pipeline reported this for three days** — the audit job is not a required check, so a red run blocks nothing and notifies no one; Dependabot could not have caught it either, since neither package is a declared dependency and security updates (the mechanism that does handle transitives) are switched off for this repo. BL-136 proposed fixes for this gap and was closed won't-fix on 2026-09-15. The same session also bumped the dev-only `undici` 6.27.0 → 6.28.0 under `mcp-server`'s `@sentry/cli` (in range at `^6.22.0`) — not required by the gate, done because the alternative was documenting a free fix and declining it; `@sentry/cli` is the release/sourcemap-upload CLI and runs on a developer machine or the CI runner only. That `npm update undici` also carried jsdom's node 8.9.0 → 8.10.0 (in range at `^8.9.0`, neither version in any advisory range) — which is why the lockfile diff is larger than two entries.
- **2026-08-04 (BL-106)** — the gate had regressed to **8 production advisories** (4 moderate, 4 high) from newly-published CVEs against already-pinned versions: `hono@4.12.32`, `fast-uri@3.1.4`, `ip-address@10.2.0`, `brace-expansion@5.0.8`. Fleet-wide drift, not introduced by a PR. Cleared by advancing each pin to its patched release, all within the same major. The `@lhci/cli → chrome-launcher → rimraf@3 → glob@7 → minimatch@3.1.5 → brace-expansion` chain cited here for months is **no longer a finding** — it resolves `brace-expansion@1.1.18` and is clean.
- **2026-07-24** — restored to prod-zero after an earlier batch of newly-published CVEs regressed the tree: a non-breaking `npm audit fix` cleared the `tar`/`sharp`/`postcss`/`svgo` chains (including a critical node-tar advisory), and the override bumps below cleared the rest.

**Package overrides** — see [package.json](../../../package.json) `overrides` block. Every entry is checked against the lockfile by [`tests/integration/overrides-honoured.test.ts`](../../../tests/integration/overrides-honoured.test.ts) (part of `npm run test:run`, a required check): an override is a security **floor**, so the guard fails when any copy an override governs resolves *below* its pin, or when the override names a package the tree no longer contains — the failure the dead-scoped-key episode below had nothing to catch it with. It deliberately does NOT fail on a copy *above* the pin: that is npm resolving past a floor that no longer binds, which is the doc's exit condition for deleting the entry, not a vulnerability. The one exception is a **scoped** override: there the governed copy must also share the override's major, because a copy npm *dropped* resolves the parent to some other major entirely (added 2026-10-24 for `miniflare → undici`). The first run of the guard (2026-09-03) found three entries in exactly that state and they were removed the same day (see the struck entries below).

- `@vercel/routing-utils → path-to-regexp: 6.3.0` (**scoped** since 2026-09-26; was a flat override) — forces the patched version inside `@vercel/routing-utils` only, to close `GHSA-9wv6-86v2-598j` without a destructive `@astrojs/vercel` downgrade. **Still load-bearing, re-verified 2026-09-03**: deleting it resolves `@vercel/routing-utils`'s copy back to the vulnerable `6.1.0`. The other copies are not governed by this entry: `wrangler` dedupes onto the same `6.3.0`, and `@lhci/cli → express@4` carries its own `0.1.13` (re-measured 2026-10-13 with `npm ls path-to-regexp --all`; the `8.4.2` copy this entry used to mention sat under `router` / `express@5` inside the v1 SDK and left the tree with `agents`). Re-evaluate when `@vercel/routing-utils` ships a clean upgrade path.
- `css-select: 7.0.0` (**top-level**, 2026-12-22) — closes the six `domutils` advisories of 2026-12-22 (vulnerable `<=4.0.2`) on the production `astro → svgo@4.1.0` chain: `css-select` 7 declares `domutils` `^4.0.2`, which resolves the patched `4.1.2`. That range still admits the vulnerable `4.0.2`, so the lockfile, not this entry, is what holds `4.1.2`, and `overrides-honoured.test.ts` checks `css-select` only (the same gap the `css-what` entry notes for `8.0.0`). The tree holds a single `css-select` node, consumed only by `svgo`, which declares `^6.0.0`, so the entry sits **above the declared major**. Accepted because `svgo` calls only `is`, `selectAll` and `selectOne`, unchanged in 7, and loads it as ESM (evidence in the 2026-12-22 history entry). Flat, per the `hono` lesson below. **Re-check trigger:** a new `css-select` consumer that uses the removed exports or `require()`s it below Node 20.19. Remove it when `svgo` declares `css-select` `^7` (or a `domutils` floor of at least `4.1.0` reaches it another way).
- `css-what: 8.1.0` (**top-level**, 2026-12-10) — closes `GHSA-4x64-245j-54h4`, `GHSA-2xp8-p559-r942` and `GHSA-9j36-46c5-8qff` (vulnerable `<8.1.0`) on the production `astro → svgo@4.1.0` chain. The tree holds a single `css-what` node, consumed by `svgo` (declaring `^7.0.0`) and `css-select`, which declared `^7.0.0` at `6.0.0` and declares `^8.0.0` at `7.0.0` since the 2026-12-22 override. So the entry sits **above the declared major**: no 7.x is patched. That is accepted because the only 8.0.0 break is ESM-only packaging, which both consumers load (evidence in the 2026-12-10 history entry). It is flat, per the `hono` lesson below. **Re-check trigger:** a new `css-what` consumer that `require()`s it from a runtime below Node 22.12. Remove it when every consumer declares a `css-what` range whose floor is at least `8.1.0`. `css-select` `7.0.0` does not qualify: its `^8.0.0` still admits the vulnerable `8.0.0`.
- `fast-uri: 3.1.9` — patched `fast-uri` for the ajv subtree, closing the host-confusion advisories `GHSA-v2hh-gcrm-f6hx` + `GHSA-4c8g-83qw-93j6`, the backslash-authority-introducer advisory from 2026-08 (vulnerable `3.0.0–3.1.4`), the four 2026-09 SSRF / host-confusion advisories (vulnerable `3.0.0–3.1.5`), the 2026-10 percent-encoded host-case advisory `GHSA-hrr3-gc8f-f4qj` (vulnerable `3.0.0–3.1.7`), and on 2026-10-24 the percent-encoded scheme-spoofing advisory `GHSA-w74x-v6f9-j3xg` and three siblings (vulnerable `<3.1.9`), which struck the version this entry pinned. Stays on the 3.x line — deliberately NOT 4.x, which would violate ajv's `^3.0.1`. **Consumers re-measured 2026-11-23, dev-only**: two `ajv@8.20.0` copies, each declaring `^3.0.1` and sharing the one top-level `fast-uri`: one under `@astrojs/check → @astrojs/language-server → volar-service-yaml → yaml-language-server`, one under `@lhci/cli → lighthouse → ajv-formats` (`npm ls fast-uri --all`). A third copy, under `stylelint → table`, left the tree with stylelint 18, which no longer depends on `table`. The consumer this entry used to name, `@modelcontextprotocol/sdk → ajv`, left the tree with `agents`. The declared range admits `3.1.9`, so the floor may no longer be what holds the version there; removing it was not tried in that change. Remove when a re-resolution without it keeps `fast-uri` at `>=3.1.9`, or when ajv widens its range to `^4`.
- `qs: 6.17.1` (**top-level**, added 2026-09-04 in #449, advanced from `6.16.0` on 2026-11-02) — closes `GHSA-x5fp-wj9c-mxmx` + `GHSA-4mjr-xmp4-gh2g` (vulnerable `<=6.15.3`) and `GHSA-6pq8-jhm2-2vcw` (vulnerable `6.7.0–6.16.0`). The tree holds a single `node_modules/qs` node. **Consumers re-measured 2026-11-17, dev-only since 2026-10-13**: `@lhci/cli → express@4.22.3` and its `body-parser@1.20.9`, both declaring `~6.16.0` (`express` was `4.22.2`, declaring `~6.15.1`, until PR #601). The `express@5` / `body-parser@2` and `express-rate-limit` consumers this entry used to list were inside the v1 SDK and left the tree with `agents`. **The floor no longer holds the version, only guarantees it.** With the entry removed in a scratch copy, both consumers resolve `qs@6.16.2` and the full `npm audit` stays at 0. But `~6.16.0` also admits `6.16.0`, which `GHSA-6pq8-jhm2-2vcw` covers, so the entry stays. Note that its `6.17.1` sits above both consumers' `~6.16.0`, as it sat above `express`'s `~6.15.1` before. Remove when express 4 ships declaring `qs >=6.16.1`, or when `@lhci/cli` stops depending on express 4.
- ~~`hono: 4.12.34`~~ (**top-level**) — **removed 2026-09-03.** It closed the hono/jsx cross-request-disclosure + header advisories and the CORS-middleware ReDoS (vulnerable `<4.12.34`). The first run of the overrides guard showed the tree resolving `hono@4.13.3` on its own (`@hono/node-server@2.1.1` peers on `^4`), so the pin governed nothing; deleted per its own exit condition, and `npm audit --omit=dev` stayed at zero. The BL-106 history stays instructive: this entry was previously scoped under `@modelcontextprotocol/sdk` and `@hono/node-server`, and **path-scoped override keys stop resolving when the parent moves in the tree** — once BL-106 dropped the SDK as a direct dependency (it is now only an `agents` peer), both scoped keys silently went dead, npm reporting `invalid: "4.12.34" from …` while leaving `4.12.32` installed. Prefer the flat form for packages that appear once in the tree; reserve scoped keys for genuine subtree-only pins (`@vercel/cli-config → zod` below). Re-add if a future resolution drops `hono` below `4.12.34`.
- ~~`@modelcontextprotocol/sdk → { express-rate-limit: 8.5.1 }` and `@hono/node-server → { ".": 2.0.11 }`~~ (scoped) — **removed 2026-09-03**, both on the exit condition named here ("re-evaluate when the SDK declares `@hono/node-server ^2`"): `@modelcontextprotocol/sdk@1.30.0` now declares `^1.19.9 || ^2.0.5` and resolves `@hono/node-server@2.1.1` and `express-rate-limit@8.6.2` unaided, above both pins, so the guard reported the entries as governing nothing. History: `@hono/node-server@2.0.11` closed its Windows serve-static path-traversal (`GHSA-frvp-7c67-39w9`, `<2.0.5`) and the `.` self-key forced a 1.x→2.x major outside the SDK's then-declared `^1.19.9`, accepted because the Worker uses the Web-standard `createMcpHandler` transport, not the Node adapter; `express-rate-limit: 8.5.1` closed the depends-on-vulnerable-`ip-address` advisory, which the flat `ip-address` pin below then covered until it too was removed on 2026-10-23.
- ~~`@modelcontextprotocol/client: 2.3.1` and `@modelcontextprotocol/sdk: 1.32.1`~~ (**top-level**, added 2026-10-09) — **removed 2026-10-13**, past the exit condition named here ("remove both when `agents` declares peers of client `>=2.2.0` and sdk `>=1.31.0`"): the cause is gone rather than fixed. `agents`, whose exact peers forced both overrides, is no longer a dependency ([ADR-0045](../adr/0045-mcp-served-by-the-sdk-handler-agents-removed.md)); `@modelcontextprotocol/sdk` left the tree with it, and `@modelcontextprotocol/client` is reached only by `mcp-server`'s own exact `2.3.1` devDependency, which is above the vulnerable range unaided. Dependabot PR #535 is superseded by the same change, which carries its `@modelcontextprotocol/server` `2.3.1` bump. History: they closed `GHSA-6qxp-vccf-f47h`, an OAuth client that could send credentials to an authorization server the MCP server chose (vulnerable client `>=2.0.0 <2.2.0`, sdk `>=1.12.0 <1.31.0`). **They deliberately overrode outside a declared range.** `agents@0.24.0`, and `0.27.0`, the latest release at the time, declared both as **exact** peers (`2.0.0` / `1.30.0`), so no in-range fix existed, and npm's only offer was a semver-major downgrade to `agents@0.20.0`. The override was accepted because neither package was on the Worker's runtime path. The Worker imported only `agents/mcp/server`, and that module's import graph reached `@modelcontextprotocol/server` and `node:async_hooks`, nothing else. `server` was not overridden and stayed on `2.0.0` with its own `core@2.0.0`. The client and SDK were reached only by `agents`' MCP-client surfaces, which the Worker never imported, and by `mcp-server`'s integration tests, whose `@modelcontextprotocol/client` devDependency was raised to `2.3.1` to match. The client nested its own `core@2.3.1`. Flat, not `agents`-scoped, per the `hono` lesson above. Dependabot PR #535, which bumped `@modelcontextprotocol/server`, ran into the same exact peer pin.
- ~~`sharp: 0.35.5`~~ (**top-level**, added 2026-10-09) — **removed 2026-11-17** (PR #601), on its own exit condition: the PR's `wrangler` `4.162.0` brings `miniflare@5.20261113.0-beta`, which pins `sharp@0.35.5` itself, so the shared node resolves `0.35.5` unaided. History: closed the librsvg advisory `GHSA-wq5f-xc86-pv6w` (vulnerable `<0.35.5`) on `astro`'s production copy. `astro` declares `^0.35.4`, so the fix was in range, but the tree holds a single `sharp` node shared with `miniflare`, which then pinned exactly `0.35.4`, and npm will not lift a shared node past an exact pin. The override lifted miniflare's copy one patch too.
- ~~`miniflare → { undici: 7.30.1 }`~~ (**scoped**, 2026-10-24) — **removed 2026-11-17** (PR #601), on its own exit condition: `miniflare@5.20261113.0-beta` (with `wrangler` `4.162.0`) pins `undici` to exactly `7.30.1`, so the nested copy holds that version unaided and `npm ls` no longer calls it `invalid`. History: `miniflare@5.20261019.0-beta` pinned `undici` to exactly `7.29.1`, which `GHSA-4qv8-2p9j-2685`, `GHSA-f72v-6w45-q472` and `GHSA-xjj6-f33q-929c` cover; the copy is `devOptional`, so it failed the production gate. Scoped because the root `undici` is `8.12.3` for other consumers and must not be pulled to 7.x. Its lock entry was hand-written (see the 2026-10-24 history entry).
- ~~`@sentry/bundler-plugins → { glob: 14.0.7 }`~~ (**scoped**, 2026-11-02 at `14.0.3`; advanced 2026-12-02) — **removed 2026-12-10**, on its own exit condition. The Sentry 11.23.0 bump left a single `@sentry/bundler-plugins` copy (`11.23.0`), which declares `glob` `^14.0.6`, and the lighthouse-reached `11.15.0` copy left the tree with it. Without the entry, `glob` stays on `14.0.7`, `rimraf`'s nested `glob@7.2.3` is unchanged, and the lockfile does not move. Re-add it at a patched version only if a future copy declares a range that admits a vulnerable `glob`. History: a floor against `GHSA-qxr8-q827-836c` (vulnerable `13.0.5`–`14.0.5`), and through `glob`'s own `minimatch` against `GHSA-g3hv-75wg-m249`. It was added at `14.0.3` above the then-declared `^13` (evidence in the 2026-11-02 history entry). By 2026-12-02 both copies then in the tree declared `^14.0.3`: `11.14.0` under the SDK-held `@sentry/astro`, and `11.15.0`, dev, through `lighthouse → @sentry/node`. So the entry sat **inside** the declared major, and it stayed because `^14.0.3` still admitted the vulnerable `14.0.4` and `14.0.5`. It was scoped so `rimraf@3`'s `glob@7` kept the version it can run.
- ~~`@vercel/nft → { glob: 14.0.3 }`~~ (**scoped**, 2026-11-02) — **removed 2026-12-02**, on its own exit condition ("remove when its parent ships declaring a `glob` range with `>=14.0.2`"). The locked `@vercel/nft@1.11.10` declares `^14.0.6`, which excludes every version `GHSA-qxr8-q827-836c` covers, and the `14.0.3` pin had become a ceiling that held the copy on the vulnerable release. Re-add it, at a patched version, only if a future `@vercel/nft` declares a range that admits one.
- `@mapbox/node-pre-gyp → { tar: 8.0.2 }` (**scoped**, 2026-12-02) — closes the `tar` advisories published from 2026-12-01 (20 when re-counted 2026-12-03; every range ends at or below `<8.0.2`; see the history entry). node-pre-gyp `2.0.3` declares `^7.4.0` and no 7.x release fixes them, so the entry sits **above the declared major**. It is accepted because the code tar 8 would break, node-pre-gyp's `install`, `package` and `testpackage` commands, is never run here. The only consumer is `@astrojs/vercel → @vercel/nft`, which uses node-pre-gyp's `find`, `versioning` and `napi` helpers and never loads `tar`. The probe and build comparison are in the history entry. **Re-check trigger:** the override applies to `@mapbox/node-pre-gyp` wherever it appears, so a new dependency whose install script runs `node-pre-gyp install` would extract its binary with tar 8 and fail. When a `hasInstallScript` package that depends on node-pre-gyp enters the lockfile, re-evaluate this entry. A nested key that scopes it to nft's copy only was rejected, because the guard does not parse nested keys and the `hono` entry shows how such keys go dead. tar 8 declares `engines: node >=22`, which matches the repo's `engines` and `.nvmrc`; moving CI or the Vercel build below Node 22 would need this entry revisited. Remove it when `@mapbox/node-pre-gyp` declares `tar` `>=8.0.2`, or when `@vercel/nft` stops depending on node-pre-gyp.
- `@vercel/cli-config → { zod: 4.6.7 }` (**scoped**, 2026-10-24) — `@vercel/cli-config@0.3.1` (under `@astrojs/vercel → @vercel/functions → @vercel/oidc`) pins `zod` to exactly `4.1.11`, covered by `GHSA-mrhx-c7xc-m3w5` (`<4.6.6`). With the override the copy dedupes onto the root `zod@4.6.7`. Remove when a `@vercel/cli-config` release pins `zod` `>=4.6.6` — `0.3.3`, the newest on 2026-10-24, still pins `4.1.11`.
- ~~`ip-address: 10.7.3`~~ — **removed 2026-10-23**, on its own exit condition. `GHSA-rxp7-6hxx-x8q5` (quadratic zone-identifier matching, vulnerable `<=10.7.3`) made the pin hold the tree ON a vulnerable version. Without it, `socks`' `^10.1.1` re-resolves to `ip-address@10.7.4`, which is above the `>=10.7.1` floor and clean. History: (**top-level**, promoted from `express-rate-limit`-scoped in BL-106 for the same path-scoping reason as `hono`) — closed three SSRF / trust-boundary-bypass advisories: leading-zero octet decoding (vulnerable `<=10.3.0`), CIDR-suffix suppression of special-use classification, and IPv4-mapped/NAT64 misclassification. Advanced from `10.3.1` on 2026-10-05 for four more: `fe80::/64` link-local, the NAT64 local-use `/48`, cross-family `isInSubnet` comparison, and an unbounded parse diagnostic (`GHSA-rpw4-54j3-4h4q`, `GHSA-2vr4-cq9g-pvrc`, `GHSA-j6r3-76f7-8jcv`, `GHSA-h3mg-xc3c-68pw`; vulnerable up to `10.7.0`). **Consumer re-measured 2026-10-13, now dev-only**: `@lhci/cli → proxy-agent → socks-proxy-agent → socks@2.8.9`, which declares `^10.1.1` (`npm ls ip-address --all`). `express-rate-limit`, the consumer this entry was written for, was inside the v1 SDK and left the tree with `agents`. The declared range admits `10.7.3`, so the floor may no longer be what holds the version there; removing it was not tried in that change. Remove when a re-resolution without it keeps `ip-address` at `>=10.7.1`.
- ~~`esbuild: 0.28.1`~~ — **removed 2026-08-21**, on the exit condition this entry itself named ("remove when the tree's esbuild consumers resolve to `>=0.28.1` naturally"). That condition is now met — but **by resolution, not by declared floors, and the distinction matters to anyone re-auditing this.** Several declared ranges still floor *inside* the vulnerable `0.17.0–0.28.0` window — `astro` and `@astrojs/vercel` both declare a dependency on `^0.28.0`, and `vite@8` declares an *optional peer* on `^0.27.0 || ^0.28.0` (peer, not dependency: vite ships no `dependencies.esbuild` entry at all). What has changed is that npm's highest-satisfying resolution now lands every one of them on `0.28.1` or above, and the committed lockfile holds that. Two consumers do floor above it on their own (`agents` at `^0.28.1`, `mcp-server` at `^0.28.2`), and `wrangler` pins an exact `0.28.1`. _(`agents` left the tree on 2026-10-13. Re-measured that day with `npm ls esbuild --all`: `0.28.2` at the root, `wrangler`'s own `0.28.1`, nothing below.)_ The override was also about to become actively wrong rather than merely redundant: being flat, it *would have* forced `mcp-server`'s newly-raised `^0.28.2` **down** to `0.28.1`, so the manifest would ask for one version and the tree install another — on master, where `mcp-server` declared `^0.28.0`, the override was still satisfiable and that conflict did not exist. Verified after removal with `npm ls esbuild --all` (no `invalid`, nothing below `0.28.1`), a clean `npm ci --dry-run`, and `npm audit --audit-level=moderate --omit=dev` → 0 vulnerabilities. **Re-add the override if a future resolution drops any consumer back to `<=0.28.0`** — the declared floors do not prevent it.
- ~~`@lhci/cli → { tmp: 0.2.7, uuid: 11.1.1 }`~~ (scoped, added 2026-07-15) — **removed 2026-11-17** (PR #601), on its own exit condition. `@lhci/cli@0.16.1` no longer depends on `tmp` at all, which the guard reported as a dead entry. It declares `uuid` `^14.0.3`, so the `11.1.1` pin had turned from a floor into a ceiling holding lhci's copy below its own range. The guard cannot see that half, because it checks floors only. Without the entry `uuid` resolves to `14.0.3`, and `npx lhci healthcheck` passes. History: `@lhci/cli@0.15.1` pinned `tmp@0.1.0`/`0.0.33` (`GHSA-52f5-9888-hmc6` + `GHSA-ph9p-34f9-6g65`, high) and `uuid@8.3.2` (`GHSA-w5hq-g745-h8pq`, moderate), and npm audit's only offer was a downgrade to `@lhci/cli@0.1.0`. The scoped override forced the patched versions inside lhci's subtree only, which also cleared the dependent `external-editor`/`inquirer` advisories.

> **Not an override** (re-confirmed 2026-11-02): the prod `brace-expansion` path is `@astrojs/vercel → @vercel/nft → glob@14 → minimatch@11`, and `@sentry/bundler-plugins` reaches it the same way. Its advisories are cleared by a lockfile bump to the patched release, which is in range for `minimatch@11`'s `^5.0.12`; no override is needed or wanted.
>
> - `GHSA-3jxr-9vmj-r5cp`, `GHSA-mh99-v99m-4gvg`, and the 2026-08 DoS bypassing the CVE-2026-14257 mitigation (vulnerable `4.0.0–5.0.8`) were cleared at `5.0.9`.
> - The three 2026-09 DoS advisories `GHSA-6j4f-fj2g-mc7p`, `GHSA-qhr7-859c-m2p7` and `GHSA-q2hr-2g5m-vwhr` (vulnerable `<5.0.12`) were cleared at `5.0.12` on 2026-10-05. See the history entry for why that lockfile bump needed an entry edit.
>
> A flat `"brace-expansion"` override was tried during BL-106 and **reverted the same session**: it forces v5 onto the dev `minimatch@3.1.5` (which declares `^1.1.7`), whose CJS build exports a named `expand`, so `glob@7`'s `braceExpand` dies with `TypeError: expand is not a function` — reproducible via `node -e "require('./node_modules/rimraf/node_modules/glob').hasMagic('C:/tmp/{a,b}.txt')"`. The 2026-07 note predicting exactly this cross-major break was right; the BL-106 entry that briefly claimed "that risk did not materialise" was wrong and is deleted. If a pin ever becomes genuinely necessary, scope it under `@vercel/nft` rather than flat.

> **Lockfile caution (learned in BL-106).** Editing `overrides` alone is not always enough: npm can keep a stale transitive pinned and report `invalid: "<wanted>" from …` while installing the old version. Do **not** hand-delete the offending `package-lock.json` entry — npm then treats the package as unnecessary and drops it from the tree entirely, which passes `npm audit` for the wrong reason. Verify with `npm ls <pkg>` (the version must not say `invalid`) and, if the pin is stubborn, confirm the intended resolution by regenerating a lockfile from scratch in a throwaway worktree before touching the committed one.
>
> **One exception: an overridden exact pin.** When the override replaces a version the parent pins *exactly* (the worked case: `miniflare`'s `"undici": "7.29.1"` while the root held `undici@8`, overridden from 2026-10-24 until `miniflare` pinned the patched version itself on 2026-11-17), `npm ls` prints `invalid` for the correct, overridden copy — npm's reporting compares against the pin, not the override. There the checks are `npm ci` (it installs the overridden version), `overrides-honoured.test.ts` (it fails on a copy below the floor **or** outside the override's major, which is what a dropped nested entry looks like) and, for a hand-set entry, a from-scratch `--package-lock-only` in a throwaway copy that writes the same entry. The `miniflare → undici` entry of 2026-10-24 was checked that way and matched byte for byte (§ npm audit policy history, above).
>
> The converse case is a lock entry that still *satisfies* its range but sits on a vulnerable version. `npm update <pkg> --package-lock-only` and `npm audit fix --package-lock-only` may leave it alone. *Editing* that one entry is allowed:
>
> 1. Set its `version`, `resolved` and `integrity` to the patched release's values from `npm view <pkg>@<ver> dist.tarball dist.integrity`.
> 2. Run `npm install --package-lock-only` so npm re-validates the tree and keeps the entry.
> 3. Diff the resolved versions to confirm nothing else moved.
>
> This was learned 2026-10-05 on `brace-expansion`; see the history entry above.

**Held version pins** — none currently. This slot previously held exact pins on `@cloudflare/workers-types` (`5.20260804.1`) and `wrangler` (`4.121.0`), added 2026-08-21 and **lifted 2026-08-22 by BL-137**. Both are back on caret ranges (`^5.20260822.1` / `^4.125.0`).

Why they existed, and why they no longer need to: from `5.20260807.2`, workers-types' `index.d.ts` declares `Buffer`, `process` and `global` at global scope. That file is a global SCRIPT, and [mcp-server/src/worker.ts](../../../mcp-server/src/worker.ts) line 1 references it, so the shadowing applied program-wide — silently, because two of the three are `any`. The pins held the shadowing out. BL-137 removed the _dependence_ instead: `mcp-server/src` no longer touches either global, ESLint forbids reintroducing them in value or type position, and a curated declaration-name allowlist test fails on any future release that adds a global we would care about. Full rationale, including what was rejected: [ADR-0020](../adr/0020-workers-types-global-shadowing-immunity.md).

> The old entry said **"patching the three call sites was rejected"**, because patching them would paper over a program-wide `any` regression while leaving the shadowing in place. That reasoning was sound, and is **not** what BL-137 did — the call sites were removed rather than patched, so the shadowing is inert rather than hidden. Note also a fact the old entry could not have known: importing from `node:process` / `node:buffer` does **not** on its own restore `@types/node` typing, because those modules export the very global binding that got redeclared. Explicit `NodeJS.Process` annotations are load-bearing at the three `process` sites — see ADR-0020 § Consequences before "simplifying" them away.

**If a future pin is needed here**, note the shape the old ones had: an exact version (not a caret) on a **direct** dependency in [mcp-server/package.json](../../../mcp-server/package.json), because a floating range re-resolves to the broken version on any lockfile regeneration — which is exactly how Dependabot proposes updates. And `wrangler` cannot be pinned independently of `@cloudflare/workers-types`: it declares the types package as a peer and raises that floor almost every release (`4.125.0` peers `^5.20260820.1`), so npm fails with `ERESOLVE` rather than warning if the two disagree.

**Automated dependency updates** — [Dependabot](../../../.github/dependabot.yml) opens PRs weekly for npm and GitHub Actions version bumps. When reviewing Dependabot PRs that update `@astrojs/vercel` or `@vercel/routing-utils`, check whether the `path-to-regexp` override can be removed by running `npm audit --omit=dev` after deleting the `overrides` block. `@cloudflare/workers-types` and `wrangler` used to carry `ignore` entries in that config to hold them below the pins above; **both were deleted together on 2026-08-22** when BL-137 lifted the pins (deleting only one would have re-created the `ERESOLVE` the pair prevented). There are no `ignore` entries now; the Sentry SDK hold was lifted on 2026-12-10 (see [§ SDK version pins](#sdk-version-pins)). Before merging any Dependabot PR that bumps `@sentry/astro`, run the placeholder-credential `astro sync` described in [§ Source map upload](#source-map-upload), because the PR's own preview never loads the integration. A workers-types release that adds a global shadowing `@types/node` fails [`workers-types-globals.test.ts`](../../../mcp-server/tests/integration/workers-types-globals.test.ts) on the Dependabot PR itself, which is the signal the blanket ignore used to suppress — see [ADR-0020](../adr/0020-workers-types-global-shadowing-immunity.md) for how to triage such a failure (curate the allowlist; do not regenerate it).

---

## Claude Code review gates

Two Claude Code PreToolUse hooks mechanically enforce the review directives in [CLAUDE.md](../../../.claude/CLAUDE.md) (Directives 2 and 7), so a session cannot lazily skip design or code review:

| Gate                          | Blocks                     | Requires                                                                                                                                                                     | Reviewer agent  |
| ----------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **Design Review Gate**        | `ExitPlanMode` (plan exit) | `.claude/tasks/plan-review.json` — verdict `APPROVE`/`USER_WAIVED`, `reviewedPlanFile` equal to the plan being exited, `planContentSha256` matching its CURRENT bytes, `reviewedAt` < 24 h | `plan-reviewer` |
| **Implementation Review Gate** | any command containing `git … push` | `.claude/tasks/impl-review.json` — verdict `APPROVE`/`USER_WAIVED`, `headSha` equal to current `git rev-parse HEAD` | `code-reviewer` |

### Setup (once per machine/clone)

```bash
npm run setup:claude-hooks
```

This runs [.claude/hooks/install.mjs](../../../.claude/hooks/install.mjs), which idempotently merges the tracked registration source [.claude/hooks/hooks.config.json](../../../.claude/hooks/hooks.config.json) into your gitignored `.claude/settings.local.json` (preserving all other keys and any personal hooks). Hooks hot-reload — no restart. **Why an installer instead of a tracked settings file**: the harness actively writes personal permission approvals into `.claude/settings.json`, so neither settings file can be tracked without leaking per-developer allowlists; the tracked config + installer keeps the registration in the repo and the personal state out of it.

### How the handshake works

- **Content/SHA binding, not consumption**: the plan marker stores a sha256 of the plan file it reviewed; the push marker stores the HEAD sha it reviewed. Editing the plan (or adding commits) after review invalidates the marker automatically — and a user *rejection* without edits, or a *failed push retry*, does NOT burn the review.
- **Fail-open pitfall (load-bearing)**: for PreToolUse hooks, only **exit 2 blocks** — any other non-zero exit is a non-blocking error and the tool call PROCEEDS. This is why the registered commands are `$CLAUDE_PROJECT_DIR`-absolute (a relative path would "Cannot find module"-exit-1 whenever the session has `cd`'d, silently disarming the gate) and why the scripts fail CLOSED (exit 2) on missing/malformed/stale markers. Unit coverage: [tests/unit/claude-hooks.test.ts](../../../tests/unit/claude-hooks.test.ts).
- **Waivers**: only the user can waive a gate. The main agent then writes the marker with verdict `USER_WAIVED`, a `waiver` field quoting the user, and the current plan-hash/HEAD-sha. Agents must never hand-write an `APPROVE`.
- **Bound to the plan being exited**: the ExitPlanMode payload carries `tool_input.planFilePath` (and the plan text). The gate blocks when the marker's `reviewedPlanFile` is a different file, and fails closed when the payload names no plan. Before 2026-09-27 it trusted the marker's own `reviewedPlanFile`, so an APPROVE for an earlier plan let a new, unreviewed plan exit.
- **Push detection is deliberately blunt**: `git … push` anywhere in the command text counts, quoted or not (only git's own options may sit between, so `git stash push` doesn't). That catches wrapped pushes — `bash -c "git push"`, `pwsh -Command`, `cmd /c`, `eval`, a quoted path to `git.exe` — without modelling any shell. The accepted cost is a false block on a command that merely mentions a push, such as an inline commit message: write that text to a file and use `git commit -F`. The hook guards against accidental unreviewed pushes; the merge is guarded by the branch ruleset and required checks. (A 2026-09-27 attempt to parse shell structure precisely grew to ~300 lines and kept leaking; don't revive it.)

### Troubleshooting

- **"Design Review Gate: … EDITED since it was reviewed"** — expected after revising a plan; send the revised plan back to `plan-reviewer`.
- **"Implementation Review Gate: … new commits exist since the review"** — expected after adding commits; re-run `code-reviewer` on the final state.
- **plan-reviewer approves but writes no marker** — the harness's plan-mode restriction (edit only the plan file) reaches the subagents too, so a reviewer run while plan mode is active may report APPROVE and decline to write `.claude/tasks/plan-review.json`, leaving ExitPlanMode blocked. Hand-writing the APPROVE is forbidden. Either the user leaves plan mode and the reviewer is re-run to write the marker, or the user waives (`USER_WAIVED` with their quoted words and the reviewer's verdict cited). Seen 2026-09-30 on BL-094.
- **Gate blocks something it shouldn't** — inspect the marker (`.claude/tasks/*.json`), fix or delete it, re-run the reviewer. Markers are gitignored runtime state in `.claude/tasks/` (the directory is kept by a tracked `.gitkeep`); deleting them is always safe (the next review recreates them).
- **Gates not firing at all** — `npm run setup:claude-hooks` hasn't been run on this machine, or `settings.local.json` was replaced; re-run the installer.

---

## Common workflows

### "I want to format the whole codebase right now"

```bash
npm run format
```

Be aware this can produce a large diff. Do it as a single standalone commit, not piecemeal during feature work — the same advice as for a `prettier-drift` Issue (§ Prettier idempotency + drift detection).

### "`prettier --check` fails locally but CI is green"

Almost certainly line endings, and it is the harder direction to diagnose because CI never tells you
anything is wrong. Confirm with:

```bash
git ls-files --eol | grep -c "w/crlf"   # expect 0
```

Any count above zero means your working tree predates the `* text=auto eol=lf` rule (or something
rewrote files behind git's back). Fix it with the renormalization sequence in § Line endings, and
re-run the count to confirm — do not trust a command's exit code here.

### "My commit was rejected by the pre-commit hook"

1. **Read the error** — the hook shows which command failed and which file triggered it
2. **Common causes**:
   - **ESLint found a non-auto-fixable violation**: open the file, fix the violation, re-stage, re-commit
   - **Prettier failed to parse your file**: syntax error in the code, fix it
   - **stylelint found a CSS error**: same remediation as ESLint
3. **`lint-staged` has already rolled back the stash**, so your working tree is back to its pre-commit state. No changes were lost.

### "CI fails but it passes locally"

Run the exact CI sequence locally:

```bash
npm ci                   # clean install from lockfile (matches CI)
npx astro check
npm run lint
npm run lint:css
npm audit --audit-level=moderate --omit=dev
npm run test:run
```

If all six pass, the failure is likely E2E-only or environment-specific. Check:

- Playwright browser version mismatch (CI uses `npx playwright install --with-deps`)
- Timezone or locale dependency (CI runs in UTC)
- Network requests the test accidentally makes (all production traffic should be mocked)

### "My push/PR ran tests when I expected it to skip"

Open the run on the Actions tab and expand the **Detect Code Changes** job's "Log gate decision" step. It prints `code`, `duplicate`, `should_run`, and the matched file list — that's exactly what the gate saw.

- **`should_run=true`, large `matched-files` list (dozens of files for a one-file push)**: paths-filter is diffing against the wrong base. Confirm `base: ${{ github.ref_name }}` is present on the paths-filter step; without it, the action defaults to the repo's default branch (`master`) and the filter sees every unmerged commit on the current branch
- **`should_run=false` but jobs still ran full flow**: a step is missing the `if: needs.changes.outputs.should_run == 'true'` guard somewhere
- **`code=true`, sensible file list on a pure docs push**: the filter matched a file you didn't expect — inspect the list. Adjust the negations or add a new one (docs directory? config file? auto-generated artifact? lock file?)
- **`duplicate=false` when a prior successful run had the same content**: on a PR run, read the `await_push` step log first — it says whether it waited on a push run and how that ended (`no recent … push run in flight` or `cap reached`); a PR opened while the push run was in flight should show a wait. Otherwise the prior run may have failed or been cancelled (only `success` conclusions dedupe), or the tree hash differs (one file changed that you didn't realize — check `git diff <prior-sha>..HEAD --stat`), or the matching run has fallen outside the 10 most recent successful runs the query examines
- **`duplicate=true` but you wanted a re-run**: there is **no event exemption any more.** The `do_not_skip` list belonged to `fkirc/skip-duplicate-actions` and did not survive the move to the hand-rolled query, so nothing — including "Re-run all jobs" — is specially exempt. What a UI re-run does is therefore not a special case, it is the ordinary rule applied again: the step re-queries the last 10 successful runs and skips only if one of them still carries this tree hash. Do not assume either outcome; read the `duplicate=` line in the re-run's own gate log. If you need the work to definitely happen, change the tree (this is the one case where a no-op commit is the honest tool, not a workaround)
- **PR blocked with a cancelled push-event check alongside a successful pull_request-event check**: the workflow's concurrency group must be scoped by `github.event_name` — without it, the two events collide in the same group and `cancel-in-progress: true` cancels the first-started run. Immediate fix: `gh run rerun <cancelled-run-id>` on the cancelled run (safe because the sibling has already completed). Durable fix: confirm the workflow's `concurrency.group` includes `github.event_name`

Never remove the positive `**` catch-all when adding more negations — with `predicate-quantifier: 'every'`, a negation-only list always produces `code=false` regardless of the actual changeset.

### "There are cancelled MCP staging deploys on every PR"

**They are almost certainly `skipped`, not `cancelled`.** GitHub draws both with a grey circle-slash icon and they are indistinguishable at list density. Check before diagnosing:

```bash
gh api "repos/:owner/:repo/actions/workflows/deploy-mcp-staging.yml/runs?per_page=20" \
  --jq '.workflow_runs[] | "#\(.run_number) \(.conclusion)"'
```

As of 2026-08-16 that workflow has **0 cancelled runs in 339**, and 21 skipped. (Cancelled runs on `deploy-mcp-production.yml` are a different, expected thing — see § Production deploy is latest-wins.)

A skipped run means one clause of the job `if:` in [deploy-mcp-staging.yml](../../../.github/workflows/deploy-mcp-staging.yml) was false. It is a **three-clause AND**, and the arms are not equally benign:

- **`event == 'push'` failed** — the upstream run was a `pull_request` event. Routine: the MCP suite fires on both `push` and `pull_request`, both runs are named `MCP Server Test Suite`, and `workflow_run` has no filter for the triggering run's event type, so GitHub creates the consumer run and the job `if:` (BL-111 fork-trust guard) then skips it. Nothing deployed because nothing should have.
- **`conclusion == 'success'` failed** — and this is **not one thing**. `failure` means the MCP suite went red and the deploy was correctly withheld: that is a real signal, not noise. `cancelled` is benign when it occurs — [test-mcp-server.yml](../../../.github/workflows/test-mcp-server.yml) runs `cancel-in-progress: true`, so a superseded run is cancelled and the *winning* push deploys (verified empirically 2026-05-31). `timed_out` and `action_required` land on the same arm; treat the list as open, not closed. For calibration: of the 21 skips to date, 15 are the `pull_request` arm and 6 are `failure` — **none has yet come from a cancellation**, so do not assume that reading.
- **`head_repository` failed** — a fork. Unexercised; the repo has no forks.

**Do not diagnose from the consumer run alone.** Its own conclusion is just `skipped`, and you cannot cross-reference by SHA: a `workflow_run` consumer is attributed to the **default branch**, so its `head_sha` and `head_branch` are master's, not the triggering run's (the real SHA is read from the event payload at the checkout step). Read the *triggering* run:

```bash
gh api "repos/:owner/:repo/actions/runs/<consumer-run-id>" \
  --jq '.referenced_workflows, .triggering_actor.login'
gh api "repos/:owner/:repo/actions/workflows/test-mcp-server.yml/runs?per_page=20" \
  --jq '.workflow_runs[] | "\(.created_at) ev=\(.event) concl=\(.conclusion) br=\(.head_branch)"'
```

and match on timestamp — the consumer is created 1–3 seconds after the run that triggered it.

**A `branches:` mismatch is not a skip cause.** If the triggering branch isn't in the consumer's `branches:` list, GitHub creates **no run record at all** — there is nothing grey to see. Positive evidence: `dependabot/**`, `docs/**` and `chore/**` upstream runs, including failed ones, produce zero staging rows because those families are deliberately absent from the consumer's list. A silent absence is the failure mode to worry about here, which is why `tests/integration/workflow-chain-integrity.test.ts` asserts `master` is in both branch lists.

### "A check never finishes — no logs, or no job at all"

Distinct from the gate-decision symptoms above: the check does not report a wrong _answer_, it reports **no** answer. Check [githubstatus.com](https://www.githubstatus.com) before investigating anything in this repo — during an Actions incident no config change helps.

Full triage (step-name vs step-count, the three job shapes, and why re-running during an incident is counterproductive) lives in [TROUBLESHOOTING.md § "A check is stuck"](../testing/TROUBLESHOOTING.md#a-check-is-stuck--running-for-minutes-with-no-logs-or-queued-with-no-job-at-all).

**This is not the `gh run rerun` case above.** That remedy applies to a check that ran and was _cancelled by a concurrency collision_, where a sibling run has already completed. A run wedged by an incident may instead report contradictory states to `gh run list` / `cancel` / `rerun` and be unrecoverable — there, close+reopen the PR is the remedy, since `reopened` creates fresh runs. The reopened runs' `await_push` step may first wait on the wedged push run, but only until that run is `MAX_AGE_S` old (45 min for the Test Suite, 15 for the MCP suite); a run older than that is ignored at once.

### "I need to temporarily skip the hook"

**Don't.** The hook exists for a reason. If you genuinely have an emergency:

```bash
git commit --no-verify -m "emergency: ..."
```

Then immediately follow up with a normal commit that fixes whatever the hook would have caught. CI will still enforce everything the hook enforces, plus tests, so `--no-verify` only defers the problem by ~1 minute.

### "I need to update a dependency and the override blocks it"

The `overrides` block in `package.json` pins `path-to-regexp: 6.3.0` **inside `@vercel/routing-utils` only** (`"@vercel/routing-utils": { "path-to-regexp": "6.3.0" }`). It used to be a flat, tree-wide override, which also forced 6.3.0 onto `express@4` (under `@lhci/cli`, declaring `~0.1.12`) — a major-version mismatch that makes Express 4 route registration throw. Nothing loaded it, so it was latent; scoping removed it. Keep new overrides scoped to the consumer that needs them. If you upgrade `@astrojs/vercel` to a version whose `@vercel/routing-utils` already resolves `path-to-regexp` 6.3.0 or later, delete the override and verify with `npm audit --omit=dev` — if it stays at zero vulnerabilities, the override is safe to remove.

### "The localization E2E spec cannot reach its server" (BL-153)

`playwright.config.ts` boots **one** dev server, on 4321 (reused locally if you already have one running), started as `npx astro dev --port 4321` rather than `npm run dev`: on Windows the `npm run` shell sat between Playwright and node, so the server outlived every run, was reused by the next, and twice died mid-suite. `tests/e2e/localization.test.ts` runs against it like every other spec; its first test fails by name if fewer than two locales are `live` in `src/i18n/locales.ts`.

The config also sets a **baseline `storageState`** for every context (`tests/e2e/helpers/storage-baseline.ts`): palette 0 and light theme, both stamped with today's date, and ambient motion switched off. The site's default look follows the date ([ADR-0040](../adr/0040-daily-look-rotation.md)) and motion is on by default ([ADR-0039](../adr/0039-ambient-motion-is-a-per-browser-design-setting.md)); without the baseline, specs would pass or fail by weekday. It seeds both the 4321 and 4325 origins, and `tests/e2e/storage-baseline.test.ts` fails if it didn't land. See [TEST_BEST_PRACTICES § 29](../testing/TEST_BEST_PRACTICES.md#29--toggling-htmldark-theme-to-measure-dark-colours).

BL-153 briefly shipped a **second** server (`astro dev --port 4326 --ignore-lock`, `PUBLIC_I18N_LIVE_LOCALES=es,pt-BR`) so that spec could run against a forced-live set. It was removed the same day: in CI both servers boot cold and share `node_modules/.vite`, and one server's dependency re-optimization invalidated hashes the other had already handed out — 4321 answered TechPar's `import('chart.js')` with `504 Outdated Optimize Dep`, the trajectory legend rendered empty, and the suite went red in two consecutive runs (trace-confirmed). **Never run two Vite dev servers against the same checkout in one Playwright run.** If a forced-live server is ever needed again, it needs its own Vite `cacheDir` — and the simpler answer is the one taken: keep the registry the single source of liveness and let the spec fail loudly when it is not met. Details: [LOCALIZATION.md § Testing](LOCALIZATION.md#testing).

### "I want to run tests only for one file"

```bash
npx vitest run tests/unit/filterLogic.test.ts
```

Or pass a name pattern:

```bash
npx vitest run -t "categorizeGrowthStage"
```

### "I want to see the coverage report locally"

```bash
npm run test:coverage
# Then open coverage/index.html in a browser
```

---

## Related documentation

- [TEST_STRATEGY.md](../testing/TEST_STRATEGY.md) — test patterns by component type
- [TEST_BEST_PRACTICES.md](../testing/TEST_BEST_PRACTICES.md) — E2E anti-patterns
- [STYLES_GUIDE.md](../styles/STYLES_GUIDE.md) — CSS conventions (enforced by stylelint)
