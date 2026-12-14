# Claude Context for GST Website Project

This document provides Claude with essential context about the GST Website project, enabling it to provide more targeted and effective assistance.

**This repo is two workspaces in one** (npm workspaces): the **Astro website** (root — static pages plus on-demand SSR, on Vercel) and the **`@gst/mcp-server`** package (`mcp-server/` — an MCP server deployed as a Cloudflare Worker at `mcp.globalstrategic.tech`). Most non-trivial work touches conventions documented in one of the two doc trees — find them before building (see 📚 Critical Documentation).

---

## 🔧 Claude Workflow Directives

### 1. Plan Mode for Non-Trivial Work

- Use plan mode for work with 3+ implementation steps or an architectural decision — that is where the Design Review Gate (Directive 2) applies. Housekeeping and diagnostic questions don't need it; answer those directly and confirm scope before planning.
- If implementation diverges from the approved plan, stop and re-plan rather than pushing through.

### 2. Design Review Gate (enforced by hook)

- **Every implementation plan must be reviewed by the `plan-reviewer` agent before ExitPlanMode.** The reviewer verifies the plan's claims against the actual codebase, checks convention compliance against the authoritative docs, hunts missed reuse and unverified assumptions, and writes `.claude/tasks/plan-review.json` with the plan's content hash.
- A PreToolUse hook **mechanically blocks ExitPlanMode** without a fresh approving marker bound to the current plan text. Editing the plan after review invalidates the marker (hash mismatch) — send the revised plan back to the reviewer.
- If the reviewer returns REVISE: fix the blockers/majors (or explicitly justify accepting a major), update the plan, re-review.
- **Only the user can waive this gate.** On an explicit waiver, write the marker with verdict `USER_WAIVED` and the user's quoted waiver — never fabricate a waiver or hand-write an APPROVE.
- Mechanics, marker schema, troubleshooting: [DEVELOPER_TOOLING.md § Claude Code review gates](src/docs/development/DEVELOPER_TOOLING.md). Fresh machine? Run `npm run setup:claude-hooks` once to arm the gates.

### 3. Subagent Strategy to Keep Main Context Window Clean

- Delegate broad research, exploration, and parallel analysis to subagents (one focused task each) so file dumps stay out of the main context.

### 4. Self-Improvement Loop

- After ANY correction from the user: **write it to the persistent memory system** as a `feedback` memory — one file per lesson in the memory directory, plus a one-line pointer in `MEMORY.md`. Capture the rule **and the why** so the correction survives the conversation ending.
- The `MEMORY.md` index is loaded automatically at the start of every session — that is how prior corrections are recalled without repeating them. There is no separate "review at session start" step to remember.
- Write rules for yourself that prevent the same mistake; before saving, check for an existing memory that already covers it and update that file rather than duplicating.
- **When a private lesson is really a repo convention, codify it here (or in the relevant doc) so every session sees it** — private memory is invisible to other sessions and collaborators.

### 5. Verification Before Done

- Never mark a task complete without proving it works
- Diff behavior between `master` and your changes when relevant
- Run unit and integration tests to verify correctness
- **Do NOT run E2E tests unless explicitly told to do so** — except when the task itself is writing or fixing E2E tests, in which case running them _is_ the verification step (use `--project=chromium` for a fast single-browser check)

### 6. No Deferred Tech Debt — Fix Now, Not Later

- **If a fix can be done in this session, do it in this session.** Do not write off remaining work as "deferred to next session," "future cleanup," or "follow-up needed" when the fix is in scope and reachable.
- **Verification work counts.** A "live exercise" or "human-driven UI verification" labeled "deferred to next session" is the same anti-pattern as a code TODO. If the live exercise can't be done in-session due to a real infrastructure constraint (e.g., a long-running subprocess that pre-dates this session's commits), substitute with a comprehensive integration test that exercises the same handler code path so engineering correctness is proven now — and document the constraint transparently, not as deferred work.
- **If you discover an existing instance of deferred tech debt while working on something else** (e.g., a closure stanza in a sibling architecture doc that says "deferred to next out-of-band run"), remediate it as part of the current task. Don't carry the bad pattern forward.
- **For surfaces with active clients**: a rename, removal, or enum tightening must ship with a coordinated migration of every known caller OR a backward-compat shim at the same boundary. Confirm with the user whether active clients exist before scoping migration work — don't assume risk when the codebase is internal.
- **Reason**: deferred tech debt compounds. Each "we'll handle that later" makes the next session harder, not easier. Closing the loop in the same session that opened it is the only sustainable rhythm.

### 7. Implementation Review Gate (enforced by hook)

- **Before any `git push`, the diff must be reviewed by the `code-reviewer` agent.** It reviews `master...HEAD` against repo conventions (reuse, styles, tests, MCP contracts), records the HEAD sha, and writes `.claude/tasks/impl-review.json`.
- A PreToolUse hook **mechanically blocks `git push`** unless the marker's `headSha` matches the current HEAD — commits added after the review force a re-review; a failed push retries without burning the review.
- Fix critical findings before pushing. **Only the user can waive** (verdict `USER_WAIVED` + quoted waiver — appropriate for trivial docs-only diffs the user has already authorized).
- Never push without explicit user authorization in the first place; an approved plan authorizes only the pushes it states.

### 8. Right-Sized Solutions

- Replace a fix you know is a hack with the proper one before presenting it; don't over-engineer obvious fixes. (plan-reviewer's Elegance pass checks design simplicity at the gate.)

### 9. Autonomous Bug Fixing

- Given a bug report, failing test, or red CI run, diagnose from the logs and fix it without waiting for step-by-step direction.
- A question about _why_ something happens is not a work order: answer it, then confirm scope with the user before changing code.

### 10. Technical Documentation Reference

- Fetch current docs rather than relying on training data for rapidly-evolving APIs and standards (Schema.org, Astro, etc.)
- Third-party service APIs and SDKs (Stripe, Anthropic, Auth0, …): use the `get-api-docs` skill (chub)
- Frameworks, libraries, and web standards: query the Context7 MCP server; fall back to WebSearch/WebFetch against official docs

### 11. Content Changes Must Include Test Updates

- After ANY content/copy change (brand names, headings, CTA text, labels), **grep `tests/` for every old string** before committing
- E2E tests frequently assert on visible text content — changing source without updating tests breaks CI
- Run: `grep -r "OLD_STRING" tests/` for each string replaced
- This is a **blocking step** — do not commit content changes without this check

### 12. Commit Convention

- Use conventional commits: `feat()`, `fix()`, `refactor()`, `docs()`, `chore()`, `test()`
- Scope in parentheses: `feat(design-system):`, `fix(e2e):`, `docs(brand):`
- Message body explains **why**, not what (the diff shows what)
- Group logically distinct changes into separate commits

### 13. PR Scope Must Match New Commits Only

- Feature branches cut from `master` and PR straight back to `master` — scope is simply `git log master..HEAD`
- Before creating a PR, confirm every commit on the branch belongs to this change; if the branch is stale, rebase-or-merge from `master` first rather than shipping unrelated divergence
- **A branch may bundle minor one-off tasks** to simplify the review cycle and integration. Work the user asks for mid-session goes on the **current** branch unless they say otherwise — never split it onto a new branch on your own call
- **Never commit to a branch whose PR has already merged** — cut a fresh branch from `master`

### 14. Developer Tooling is Authoritative

- Before suggesting or implementing changes to linting, formatting, type-checking, pre-commit hooks, or CI, read [DEVELOPER_TOOLING.md](src/docs/development/DEVELOPER_TOOLING.md) first
- The authoritative local validation sequence (matches CI) is:
  ```
  npx astro check && npm run lint && npm run lint:css && npm run test:run
  ```
  If all four pass locally, CI will almost certainly pass — **for website-only changes**
- **Touching `mcp-server/`? Those four are NOT sufficient.** `astro check` type-checks the root program, whose tsconfig explicitly `exclude`s `mcp-server`, and Vitest transpiles without type-checking — so an mcp-server type error passes all four _and_ `test:mcp`, while failing CI (`test-mcp-server.yml` runs `typecheck` then `build` = `tsc --noEmit && node build.mjs`; a red run there also suppresses the staging-deploy chain). Additionally run:
  ```
  npm -w @gst/mcp-server run typecheck && npm run test:mcp && npm run test:docs
  ```
- **Every commit is auto-formatted by the husky pre-commit hook** — lint-staged runs `eslint --fix` (scripts and `.astro`), `stylelint --fix` (`.astro` and `.css`), then `prettier --write` and `prettier --check` on staged files (exact globs: `lint-staged` in `package.json`). Your staged files may look different in the final commit than in your working tree. This is intentional and documented
- **`npm audit` policy**: production dependencies must stay at zero advisories (enforced via `--audit-level=moderate --omit=dev` in CI). Dev-only advisories are tolerated case-by-case
- **Do not add or edit hooks, lint configs, or CI jobs without updating [DEVELOPER_TOOLING.md](src/docs/development/DEVELOPER_TOOLING.md)** — the doc is the single source of truth for new contributors and future sessions
- **Do not use `git commit --no-verify`** unless you are explicitly told the change is an emergency and the user has agreed to the follow-up. CI will still enforce what the hook would have caught, so `--no-verify` only defers the problem

### 15. Shell Commands, Permissions & Secrets

**Permission mode is per-developer.** It lives in the gitignored [`.claude/settings.local.json`](.claude/settings.local.json) (the same file carrying the review-gate hook registration) and `.claude/settings.json`. Some developers run `defaultMode: "bypassPermissions"`, which is an accepted choice; others keep an allowlist of **broad family prefix rules** (`Bash(git *)`, `Bash(npm *)`, PowerShell mirrors) plus a small deny set (sudo, catastrophic `rm -rf` shapes, `git push --force`). Either way, the **review-gate hooks (Directives 2 and 7) fire regardless of permission mode** — they are PreToolUse hooks, not permission rules.

For allowlist setups: the permission matcher evaluates compound commands **per-subcommand** (separators: `&&`, `||`, `;`, `|`, `&`, and newlines) — a chained command runs without prompting when every subcommand matches an allow rule or is built-in read-only (`ls`, `cat`, `cd`, `grep`, read-only `git`, …).

**Rules (every mode):**

- **Compound commands are fine** — use them where they read naturally (e.g. `git add X && git commit -F msg.txt` for atomic sequences).
- **On a prompted setup, a permission prompt signals a genuinely novel command family.** Prefer proposing a durable family rule (`Bash(<tool> *)`) for the user to add over one-shot exact approvals — exact strings with embedded paths/SHAs/messages rarely recur and bloat the settings file.
- **Quoted multiline content fragments matching** — newlines act as subcommand separators, so an inline multiline `-m "…"` commit message will prompt. Use `git commit -F <file>` with the message written via the Write tool.
- **Env-var prefixes on non-safe variables aren't stripped**: `FOO=bar cmd` prompts even when `cmd` is allowed. Set env inside scripts, or use an env-override the script reads.
- **Never inline raw secrets in any shell command** (yours or ones you ask the user to run) — use env-var references so tokens stay out of scrollback, history, and transcripts. `wrangler secret put` reads from stdin.
- **Prefer dedicated tools over shell pipelines.** `Grep` for content search, `Glob` for file patterns, `Read` for file contents — these bypass the shell entirely and are always allowed.
- **Never attempt to work around a deny rule** — a denied shape is an operator decision, not an obstacle.

---

## 📋 Project Overview

**GST Website** — a modern, high-performance website (mostly static, with on-demand SSR where it needs fresh data) for Global Strategic Technologies, plus the GST MCP server exposing the Hub tools to LLM clients.

- **Website**: Astro 7.x + Vite, static pages plus on-demand SSR via the Vercel adapter (`/hub/radar`, ISR-cached), deployed to Vercel
- **MCP server** (`mcp-server/`, workspace `@gst/mcp-server`): TypeScript MCP server; runs over stdio locally and as a **Cloudflare Worker** remotely (staging + production); Upstash Redis for caching/rate-limiting; Sentry + custom observability
- **Testing**: Vitest (unit/integration, both workspaces) + Playwright (E2E, website)
- **Package Manager**: npm (the root package plus one workspace, `mcp-server`)
- **Node Version**: `^22.12.0 || ^24.0.0 || >=26.0.0` (`engines` in `package.json`; `.nvmrc` pins 22)

## 🎨 Design System

- **Design Philosophy**: Tech brutalist with a four-state theme (light, dim light, dim dark, dark) and frosted-glass aesthetic
- **Start here for any styling work**: [src/docs/styles/STYLES_GUIDE.md](src/docs/styles/STYLES_GUIDE.md) — the single entry point; it links the token catalog ([VARIABLES_REFERENCE.md](src/docs/styles/VARIABLES_REFERENCE.md)) and brand decisions ([BRAND_GUIDELINES.md](src/docs/styles/BRAND_GUIDELINES.md))
- **Palette system**: alternative color palettes in `src/styles/palettes.css` — applied to `<html>` via class; the look rotates daily and a manual pick holds until local midnight (ADR-0040, BRAND_GUIDELINES § Alternative Palette System)
- **Delta icon**: Use `DeltaIcon.astro` component (inline SVG with `currentColor`) — never `<img>` tags
- **Published downstream to claude.ai/design**: the tokens + `.brutal-*` vocabulary are synced to a Claude Design project so the design agent builds on-brand UI — see [CLAUDE_DESIGN_SYNC.md](src/docs/development/CLAUDE_DESIGN_SYNC.md). **Renaming a class or token means re-syncing**; it goes stale silently. Never hand-write React versions of `.astro` components for it

## 🗂️ Project Structure

Deliberately shallow — for full detail use the two doc-tree indexes ([src/docs/README.md](src/docs/README.md), [mcp-server/src/docs/README.md](mcp-server/src/docs/README.md)). Counts are omitted on purpose; they rot.

```
gst-website/
├── src/                        # WEBSITE workspace (Astro)
│   ├── components/             # Root components (DeltaIcon, Header, Hero, SEO, …)
│   │   └── brand/ hub/ portfolio/ radar/ techpar/   # Feature component dirs
│   ├── data/                   # Structured data
│   │   ├── ma-portfolio/projects.json   # Portfolio entries (see 📊 Data Management)
│   │   ├── common/             # Shared taxonomies (funding stages, stage adapters)
│   │   ├── diligence-machine/ infrastructure-cost-governance/ techpar/
│   │   ├── regulatory-map/     # Per-regulation JSON files
│   │   └── palettes.ts         # Palette metadata
│   ├── pages/                  # Routes: index, brand, services, about, ma-portfolio,
│   │   └── hub/                #   privacy, terms, 404/500, [locale]/, data/ + hub/{tools/,radar/,library/,mcp/}
│   ├── page-templates/         # One body per Tier A route, shared by every locale (LOCALIZATION.md)
│   ├── i18n/                   # Locale registry + per-locale string catalogs
│   ├── lib/                    # Server-side helpers (e.g. the Inoreader client)
│   ├── schemas/                # Zod input schemas shared with the MCP tools
│   ├── scripts/                # Client-side TS (palette-manager, …)
│   ├── styles/                 # variables.css → typography → interactions → palettes →
│   │   └── components/         #   global.css + extracted component modules
│   ├── layouts/BaseLayout.astro
│   ├── docs/                   # WEBSITE doc tree (adr/ analytics/ architecture/ development/
│   │                           #   hub/ operations/ security/ seo/ styles/ testing/)
│   └── utils/                  # Engine modules for Hub tools (TechPar, ICG, Tech Debt)
├── mcp-server/                 # MCP SERVER workspace (@gst/mcp-server)
│   ├── src/tools/ prompts/ resources/ schemas/ lib/ observability/ auth/ oauth/ trial/ ratelimit/ cache/
│   ├── src/docs/               # SERVER doc tree — ARCHITECTURE.md is the maintained
│   │                           #   system reference; tools/<tool>/CONTRACT.md + USAGE.md
│   ├── tests/                  # Server unit + integration suites (run: npm run test:mcp)
│   ├── observability/          # SLO baselines, runbooks, alert evaluator scripts
│   └── wrangler.toml           # Worker config (staging + production envs)
├── tests/                      # Website unit/ integration/ e2e/ suites
├── .claude/                    # CLAUDE.md, agents/, skills/, hooks/, tasks/ (review-gate markers)
├── .github/workflows/          # CI/CD (see DEVELOPER_TOOLING.md for the pipeline map)
└── public/                     # Static assets (+ runtime-fetched data)
```

## 🚀 Key Development Commands

The **authoritative command table** (all scripts, both workspaces) lives in [DEVELOPER_TOOLING.md § Quick reference](src/docs/development/DEVELOPER_TOOLING.md). Daily drivers:

```bash
npm run dev                    # Dev server (http://localhost:4321)
npm run build                  # Production build
npm run test:run               # Website unit + integration (once)
npm run test:mcp               # MCP server suite (delegates to the workspace)
npm run test:docs              # Docs guards: link/anchor integrity + VARIABLES_REFERENCE↔variables.css parity + design-sync name/ROOTS parity + published MCP tool counts + mcp-server generated-bundle freshness + i18n catalog parity/staleness (required CI check)
npm run i18n:stamp             # Stamp translation sidecars against current English AFTER review (never to silence the guard) — see LOCALIZATION.md
npm run test:e2e               # Playwright E2E (only when told — see Directive 5)
npm run lint / lint:css        # ESLint / stylelint
npm run setup:claude-hooks     # One-time per machine: arm the review-gate hooks
npm run radar:seed / unseed    # Populate/clear the local stdio MCP radar snapshot (mock data, no API calls)
npm run radar:stub             # Serve a fake /radar/snapshot for the WEBSITE (different consumer from radar:seed)
```

## 📚 Critical Documentation

**Master index**: [src/docs/README.md](src/docs/README.md) — links to every documentation directory with use-case navigation. Start here when looking for any website-side project documentation.

### MCP Server & Architecture Decisions

The `@gst/mcp-server` workspace has its **own** maintained doc tree — the website master index above does not contain it. Start there for anything server-side:

- **MCP server docs home**: [mcp-server/src/docs/README.md](mcp-server/src/docs/README.md) — navigator for the server's internal doc surface (tools, resources, prompts, operations, testing)
- **System architecture (maintained reference)**: [mcp-server/src/docs/ARCHITECTURE.md](mcp-server/src/docs/ARCHITECTURE.md) — system shape, remote transport & request flow, auth/CORS/deploy topology, rate limiting, radar pipeline, observability. Code comments cite its anchors — treat them as load-bearing
- **Whole-estate architecture map**: [src/docs/architecture/README.md](src/docs/architecture/README.md) — website + MCP server in the five layers of the Business Architectures article (mermaid, that directory only — ADR-0037). A map, not a second territory: it links the maintained references above rather than redrawing them
- **Architecture Decision Records**: [src/docs/adr/README.md](src/docs/adr/README.md) — load-bearing design decisions distilled from closed initiatives. **Making a new architectural decision? Write an ADR for it in the same PR** (see [adr/TEMPLATE.md](src/docs/adr/TEMPLATE.md))

### Developer Tooling (Lint, Format, Hooks, CI)

- **Authoritative reference**: [src/docs/development/DEVELOPER_TOOLING.md](src/docs/development/DEVELOPER_TOOLING.md) — quick-reference table of all scripts, pre-commit hook flow, CI pipeline diagram, config file locations, review-gate mechanics, troubleshooting
- **When to read it**: before touching `.prettierrc.json`, `eslint.config.mjs`, `.stylelintrc.json`, `tsconfig.json`, `.husky/*`, `.github/workflows/*.yml`, `.claude/hooks/*`, or the `scripts` / `lint-staged` / `overrides` sections of `package.json`

### Testing & CI/CD

- **Start here**: [src/docs/testing/README.md](src/docs/testing/README.md) — use-case-based navigation to all testing docs
- **Writing or fixing E2E tests**: read [src/docs/testing/TEST_BEST_PRACTICES.md](src/docs/testing/TEST_BEST_PRACTICES.md) first — a numbered catalog of documented anti-patterns that cause flaky failures, with fixes
- **Writing new tests**: read [src/docs/testing/TEST_STRATEGY.md](src/docs/testing/TEST_STRATEGY.md) for test patterns by component type
- **Tests failing**: check [src/docs/testing/TROUBLESHOOTING.md](src/docs/testing/TROUBLESHOOTING.md) before debugging manually

### Development Roadmap

- **Development Backlog**: [src/docs/development/BACKLOG.md](src/docs/development/BACKLOG.md) - All open initiatives consolidated with user stories (open + deferred/candidate items only; completed stanzas are pruned — recover via `git log`)
- **Initiative-doc lifecycle**: closed-initiative design docs are distilled into maintained docs/ADRs, then archived — see [src/docs/development/README.md § Initiative-doc lifecycle](src/docs/development/README.md). Never leave a closed initiative's doc in the active directory; never archive without distilling first.
- **Sentry Setup**: [src/docs/development/SENTRY_MANUAL_SETUP.md](src/docs/development/SENTRY_MANUAL_SETUP.md) - Alert rules, source maps, consent gating

### Localization (BL-153)

- **Operating manual**: [src/docs/development/LOCALIZATION.md](src/docs/development/LOCALIZATION.md) — locale registry (`src/i18n/locales.ts`), catalogs `src/i18n/<locale>/<ns>.json` with English as the schema, `useTranslations(locale, ns)` in templates, one template per route under `src/page-templates/`, draft→live checklist. Decisions: [ADR-0030](src/docs/adr/0030-website-locale-model.md)
- **Every user-visible string on a Tier A page or in the chrome goes through a catalog** — no literals in templates; every English edit needs the other locales revisited and re-stamped (`npm run i18n:stamp`), or `test:docs` fails on staleness
- **Editing a regulation file (`src/data/regulatory-map/*.json`) touches three locales**: run `npm run i18n:sync-regulatory-map`, retranslate the stale es and pt-BR `regulatory-map-data` keys, then stamp — the files stay English for the MCP server, the page serves translations from `/data/` endpoints (ADR-0030, 2026-10-28)
- **Locale codes and URL prefixes are typed in ONE file** — `tests/unit/i18n-no-stray-literals.test.ts` fails on a quoted `'pt-BR'` / `'/es/'` anywhere else in `src/`

### Security

- **Security headers & CSP**: [src/docs/security/SECURITY_HEADERS.md](src/docs/security/SECURITY_HEADERS.md) — header inventory, CSP allowlist, how to add external services
- **Before adding any external script, API, or embed**: check the CSP allowlist and update both `vercel.json` and `src/middleware.ts`
- **Secrets**: never inline in shell commands or chat (Directive 15); inventory at [src/docs/operations/SECRETS_INVENTORY.md](src/docs/operations/SECRETS_INVENTORY.md)

### Analytics

- **Google Analytics Setup**: [src/docs/analytics/GOOGLE_ANALYTICS.md](src/docs/analytics/GOOGLE_ANALYTICS.md) - GA4 integration guide
- **Analytics Documentation**: [src/docs/analytics/README.md](src/docs/analytics/README.md)

## 🤖 Claude Agents

Specialized agents in `.claude/agents/`. Use the right agent for the task:

| Agent                            | Use When                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| **plan-reviewer**                | MANDATORY before ExitPlanMode (Directive 2) — adversarial design review, writes plan-review marker |
| **code-reviewer**                | MANDATORY before `git push` (Directive 7) — reviews the diff, writes impl-review marker            |
| **javascript-typescript-expert** | TS architecture, cross-workspace types/schemas, type-check failures                                |
| **test-automation-specialist**   | Writing/fixing Vitest & Playwright tests, test strategy, coverage, CI test workflows               |
| **ui-ux-playwright-reviewer**    | Screenshot-backed visual/UX/accessibility review of a changed page or component                    |
| **performance-testing-expert**   | Lighthouse CI regressions, performance budgets, MCP Worker latency vs SLO baselines                |
| **technical-debt-analyst**       | Refactor scoping, debt triage, code/doc drift                                                      |

### Claude Skills

Repo skills in `.claude/skills/` (single `SKILL.md` with YAML frontmatter; keep them procedural and pointer-based — never restate styling facts a doc owns): **gst-page-content** (page copy: audience, voice, sentence/CTA formulas, content-type structure — styling defers to STYLES_GUIDE), **gst-ma-portfolio-card** (insert portfolio entries into `projects.json`), **get-api-docs** (fetch third-party API docs via chub). Adding or changing a skill? Update this roster line in the same PR.

## 🔄 Git Workflow

### Branch Strategy (trunk-based)

- **`master` is the trunk** — production-ready; every PR targets it directly
- **Feature branches** cut from `master`, named with a CI-covered family prefix: `feat/`, `fix/`, `feature/`, `docs/`, `chore/` (these families are wired into the CI push-trigger lists — a new prefix family must be added there too, see DEVELOPER_TOOLING.md)
- **`dev` is retired** (dormant since 2026-05-31) — do not branch from or merge to it
- **Merge commits, never squash** — PR merges use "Create a merge commit" (squash and rebase merging are disabled in the repository settings). A squash rewrites SHAs, which strands any branch still holding the originals and produces conflicts with no real disagreement in them — see [DEVELOPER_TOOLING.md](src/docs/development/DEVELOPER_TOOLING.md) for the remedy
- **Never `git push` without explicit user authorization** — an approved plan authorizes only the pushes it states; pushes are additionally gated by Directive 7

### PR Requirements

- Required status checks (branch ruleset): **E2E Tests (Playwright)**, **Unit & Integration Tests**, **Lint & Type Check**, **Verify doc links**, and **`lighthouse`** (CLS ≤ 0.1 gate; see DEVELOPER_TOOLING.md) — plus branch up-to-date (strict policy). A PR stuck BLOCKED after "Update branch": close + reopen (see [DEVELOPER_TOOLING.md § On every push to …](src/docs/development/DEVELOPER_TOOLING.md#on-every-push-to-master-feat-fix-feature-dependabot-docs-chore-and-prs-to-master))
- Review gates (Directives 2 & 7) precede the PR; CI enforces the rest

## 📊 Data Management

### Portfolio Data

- **Source**: `src/data/ma-portfolio/projects.json` — validated by schema-integrity unit tests (`npm run test:run`), which are the authoritative field list
- **PREPEND new entries** (don't append) — the UI renders in file order with no sort; newest belongs on top
- **New theme or growth stage?** Add its label to all three `ma-portfolio` catalogs and stamp (`tests/unit/portfolio-labels.test.ts` fails until you do; LOCALIZATION.md § Tool scripts)
- **Money stays in the report's currency** (`arr`, `arrNumeric`, `currency`); the combined-ARR headline converts to USD with the fixed rates in `src/utils/portfolio-arr.ts`. **New currency?** Add it to `SUPPORTED_CURRENCIES` (`src/schemas/portfolio.ts`, shared with the MCP server), a rate to `USD_PER_UNIT`, and a symbol to `tests/unit/data-validation.test.ts`
- **Update flow**: edit → `npm run test:run` → commit. Push/PR only with user authorization (Directive 7)

## 🔍 Code Quality Standards

### Testing Standards

- **Doc pointers**: see 📚 Testing & CI/CD above — TEST_STRATEGY for what to write, TEST_BEST_PRACTICES before touching E2E
- **Unit**: fast, isolated, mocked · **Integration**: real dependencies, isolated data · **E2E**: critical user journeys only
- **Coverage**: 70% line threshold on the covered scopes (see `vitest.config.ts` / mcp-server config for exact include lists)
- **Never bump a timeout to fix a failing/flaky test** — diagnose the root cause. In the mcp-server suite, a 5000ms timeout in a Worker-booting (`unstable_dev`) file is a real signal, not a flake to rerun: `unstable_dev` resolves when workerd spawns, but the first `worker.fetch()` pays seconds of module-graph JIT, which lands on the first `it` (5000ms default) unless the file spends it in `beforeAll` (60s budget). So a new `unstable_dev` file must warm in `beforeAll` via `mcp-server/tests/helpers/warm-worker.ts`, and if a warmed file still times out locally, purge `mcp-server/.wrangler` (accumulated local state inflates first-KV-touch; CI is unaffected). For any suite failure, **capture the failing test name before you rerun** — a green rerun destroys the evidence — and **redirect suite output to a file rather than piping it through `grep`**. Measurements: [WORKER_BOOT_LATENCY_BL-149.md](src/docs/development/_archive/WORKER_BOOT_LATENCY_BL-149.md)
- **Pre-existing test debt is not a free pass** — small failing tests in your touched area get fixed in the current PR, not waved through
- **Playwright: never set `permissions` at project level** in `playwright.config.ts` — desktop permissions crash mobile device contexts; grant per-test with `context.grantPermissions()` guarded by `browserName`

### CSS Styling Standards

- **Before writing or modifying any CSS**, read [src/docs/styles/STYLES_GUIDE.md](src/docs/styles/STYLES_GUIDE.md) — the single entry point for all styling conventions (tokens catalog: [VARIABLES_REFERENCE.md](src/docs/styles/VARIABLES_REFERENCE.md))
- **All colors, spacing, font sizes, and transitions come from the design system** — CSS variables and utility classes only; never hardcode values
- **All four theme states must work automatically** — use variables; the selectors are `html.dark-theme` and `html.theme-dim` (never on `body`) — see STYLES_GUIDE § Dim states
- **Palette overrides** in `palettes.css` — applied to `<html>` via class (like dark-theme); see BRAND_GUIDELINES.md § Alternative Palette System
- **Delta icons**: use `DeltaIcon.astro` component — never `<img>` tags (cannot inherit palette/theme colors via `currentColor`)
- **Buttons include frosted-glass** by default (`backdrop-filter: blur(2px)`, semi-transparent backgrounds) — see STYLES_GUIDE.md § Frosted Glass
- **Responsive design desktop-first** — base styles for desktop, `max-width` breakpoints for smaller screens
- **Astro `<style>` is scoped by default** — extracting markup into a sibling component silently breaks any class selector targeting it from the source file; restyle in the new component (or use `:global()` deliberately)
- **Renaming a `.brutal-*` class or a design token? It has a downstream consumer** — the design system is published to claude.ai/design and names classes explicitly, so a rename silently produces unstyled output there. Re-sync per [CLAUDE_DESIGN_SYNC.md](src/docs/development/CLAUDE_DESIGN_SYNC.md)

## 🚢 Deployment

- **Website**: Vercel — auto-deploys on push to `master`, preview deploys for PRs. Build `npm run build`, output `dist`. Trailing-slash canonicalization lives in `vercel.json` (`trailingSlash: true`) — NOT in `astro.config.mjs` (`'always'` breaks the dev server)
- **MCP Worker**: fully CI/CD — **staging auto-deploys** on a green MCP test run from a same-repo push (`deploy-mcp-staging.yml`; fork `pull_request` runs are refused — BL-111); **production** deploys on master merges touching Worker source, gated by the `mcp-production` GitHub Environment approval, latest-wins concurrency (`deploy-mcp-production.yml`); manual rollback via `rollback-mcp.yml`. **Never instruct anyone to manually rebuild/redeploy the Worker** — merge and let the pipeline run. Details: [mcp-server/src/docs/operations/DEPLOY.md](mcp-server/src/docs/operations/DEPLOY.md)

## 💡 Common Tasks

### Adding a New Component

1. Create `.astro` file in `src/components/`
2. Follow existing component patterns and CSS Styling Standards (above)
3. Add unit tests; if user-facing, add E2E tests
4. Test in all four theme states (light, dim light, dim dark, dark) at desktop, 768px, and 480px

### Adding a New Page

1. **Model page**: [src/page-templates/HubPage.astro](src/page-templates/HubPage.astro) with its one-line route wrapper [src/pages/hub/index.astro](src/pages/hub/index.astro) — copy that shape (BaseLayout + composed components, copy from a catalog, `locale` prop), don't hand-roll structure. The **in-repo control examples** for every component/token are [src/pages/brand.astro](src/pages/brand.astro) + [src/components/brand/](src/components/brand/) (see STYLES_GUIDE § In-repo control examples)
2. Design-system tokens only — no hardcoded colors, spacing, font sizes (stylelint enforces colors; see STYLES_GUIDE)
3. Verify in all four theme states AND every palette (PalettePanel pop-out from /brand — see BRAND_GUIDELINES § Alternative Palette System)
4. Desktop-first responsive: base styles for desktop, `max-width` overrides at 768px and 480px
5. Page copy: use the `gst-page-content` skill (audience, voice, structure)
6. Add E2E coverage per [TEST_STRATEGY.md](src/docs/testing/TEST_STRATEGY.md); ensure the route is covered by `tests/e2e/accessibility.test.ts`
7. **Decide the page's tier** ([LOCALIZATION.md § Content tiers](src/docs/development/LOCALIZATION.md)). Tier A (every locale) or Tier B (a hub tool or similar page, localized after launch): body in `src/page-templates/`, copy in `src/i18n/<locale>/<ns>.json`, one row in `TIER_A_ROUTES` / `TIER_B_ROUTES` + one in the template registry (a tool script gets its strings from a JSON island — LOCALIZATION.md § Tool scripts). English-only: an ordinary page under `src/pages/`, linked from localized pages with the English-only notice

### Working with Palettes

1. Palette definitions: `src/styles/palettes.css` (CSS variable overrides per `html.palette-N`)
2. Palette metadata: `src/data/palettes.ts` (names, concepts, token tips)
3. Palette JS logic: `src/scripts/palette-manager.ts` (switching, color editing, panel controls)
4. To add a new palette: add `--altN-*` variables in `palettes.css` (light + dark), add `html.palette-N` override block, add it to the `:not()` lists in `palettes.css` § Dim-light inks (ADR-0038) and to `ALT_PALETTES` in `tests/integration/ink-token-contrast.test.ts`, add entry to `palettes.ts`, and decide its weekday per ADR-0040 — `DAY_TO_PALETTE` in `src/scripts/daily-look.ts` has seven slots for seven palettes, and `tests/unit/daily-look.test.ts` fails until the new palette has a place; then run `npm run media:pwa-assets` for its tab icon (`tests/integration/pwa-assets.test.ts` fails until it exists)
5. PalettePanel renders site-wide from `BaseLayout.astro`; visible on `/brand` always, other pages via pop-out toggle

### Updating Portfolio Data

1. Edit `src/data/ma-portfolio/projects.json` — **prepend** the new entry (see 📊 Data Management)
2. A new theme or growth stage also needs its label in the three `ma-portfolio` catalogs, then `npm run i18n:stamp`
3. Run: `npm run test:run` to validate schema
4. Commit; push/PR only with user authorization

### Extending an MCP Tool

1. Read the tool's `CONTRACT.md` + `USAGE.md` under `mcp-server/src/docs/tools/<tool>/` and [ARCHITECTURE.md](mcp-server/src/docs/ARCHITECTURE.md)
2. **Tool↔prompt parity**: extending a tool's inputs must also extend its companion `gst_*` prompt (wire-shape adapters) and self-document id/enum args in `.describe()` so a cold LLM call can discover valid values
3. Run `npm run test:mcp` (contract-parity and prompt-compat tests enforce much of this)
