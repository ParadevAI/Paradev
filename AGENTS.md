# Paradev Monorepo

Paradev is an agent-first development platform, with an Electron desktop IDE, Next.js web apps, and an Expo mobile app as the main customer-facing surfaces. It's a Turborepo monorepo, deployed apps are in apps/ and supporting packages are in packages/, and we use tRPC for the api.

You're working inside a Paradev workspace, an isolated checkout of this repo — a git worktree on a
machine someone owns, a plain clone at `/workspace` in a cloud workspace. "Workspace" in a user
message means that, not an editor workspace.

## CLA check

After opening or updating a PR, run `gh pr view <upstream-url> --json comments,commits,statusCheckRollup`.
Wait briefly for `CLAAssistant`. Skip signing if it passes. If the result or signer
is unclear, share the [signing instructions](./CONTRIBUTING.md#signing-the-cla) instead.

Check `gh api user --jq .login`. If the CLA bot from GitHub Actions requests that account's
signature by name or as sole commit author, ask once. Skip anyone who already posted
the signing comment. Link the PR and fill in the login and number.

> Have you read and agreed to the [CLA](https://github.com/paradevai/paradev/blob/main/CLA.md)
> for this and future PRs? May I post “I have read the CLA Document and I hereby sign the CLA”
> as @login on PR #number? **Yes, sign** / **Skip for now**

Only after an explicit yes to both questions, recheck the account and PR. If the same
account still needs to sign and hasn't posted the comment, run once
`gh pr comment <upstream-url> --body 'I have read the CLA Document and I hereby sign the CLA'`.
Verify the bot's response. Report pending checks and other unsigned authors.

## Project Structure

All projects in this repo should be structured like this:

```
app/
├── page.tsx
├── dashboard/
│   ├── page.tsx
│   ├── components/
│   │   └── MetricsChart/
│   │       ├── MetricsChart.tsx
│   │       ├── MetricsChart.test.tsx      # Tests co-located
│   │       ├── index.ts
│   │       └── constants.ts
│   ├── hooks/                             # Hooks used only in dashboard
│   │   └── useMetrics/
│   │       ├── useMetrics.ts
│   │       ├── useMetrics.test.ts
│   │       └── index.ts
│   ├── utils/                             # Utils used only in dashboard
│   │   └── formatData/
│   │       ├── formatData.ts
│   │       ├── formatData.test.ts
│   │       └── index.ts
│   ├── stores/                            # Stores used only in dashboard
│   │   └── dashboardStore/
│   │       ├── dashboardStore.ts
│   │       └── index.ts
│   └── providers/                         # Providers for dashboard context
│       └── DashboardProvider/
│           ├── DashboardProvider.tsx
│           └── index.ts
└── components/
    ├── Sidebar/
    │   ├── Sidebar.tsx
    │   ├── Sidebar.test.tsx               # Tests co-located
    │   ├── index.ts
    │   ├── components/                    # Used 2+ times IN Sidebar
    │   │   └── SidebarButton/             # Shared by SidebarNav + SidebarFooter
    │   │       ├── SidebarButton.tsx
    │   │       ├── SidebarButton.test.tsx
    │   │       └── index.ts
    │   ├── SidebarNav/
    │   │   ├── SidebarNav.tsx
    │   │   └── index.ts
    │   └── SidebarFooter/
    │       ├── SidebarFooter.tsx
    │       └── index.ts
    └── HeroSection/
        ├── HeroSection.tsx
        ├── HeroSection.test.tsx           # Tests co-located
        ├── index.ts
        └── components/                    # Used ONLY by HeroSection
            └── HeroCanvas/
                ├── HeroCanvas.tsx
                ├── HeroCanvas.test.tsx
                ├── HeroCanvas.stories.tsx
                ├── index.ts
                └── config.ts

components/                                # Used in 2+ pages (last resort)
└── Header/
```

1. **One folder per component**: `ComponentName/ComponentName.tsx` + `index.ts` for barrel export
2. **Co-locate by usage**: If used once, nest under parent's `components/`. If used 2+ times, promote to **highest shared parent's** `components/` (or `components/` as last resort)
3. **One component per file**: No multi-component files
4. **Co-locate dependencies**: Utils, hooks, constants, config, tests, stories live next to the file using them

### Exception: shadcn/ui Components

The `src/components/ui/` and `src/components/ai-elements` directories contain shadcn/ui components. These use **kebab-case single files** (e.g., `button.tsx`, `base-node.tsx`) instead of the folder structure above. This is intentional—shadcn CLI expects this format for updates via `bunx shadcn@latest add`.

## Database

Drizzle ORM, schema in `packages/db/src/`. Follow `.agents/skills/db-migrations/SKILL.md` to generate
migrations and to clear its production safety checklist before opening the PR. Never hand-edit `packages/db/drizzle/` (SQL, `meta/_journal.json`, snapshots) without
explicit user confirmation, and never apply migrations against a shared or production database.

## Releases

Use the [release skill](.agents/skills/release/SKILL.md) to recommend a version from the
changes that will ship. Cut desktop, host-service, and CLI together on a dedicated branch
using the [release runbook](scripts/release/README.md). A *canary* is a separate thing: `bash scripts/release-canary.sh
[commit]` builds the rolling internal `desktop-canary` prerelease, not a versioned release.

## Plugins

First-party plugins live in `plugins/<name>/`: a `plugin.json` manifest and `skills/`. A plugin
ships no code — agents reach its tools through `/mcp/plugins/<marketplace>/<plugin>` on the API,
which proxies to the vendor's MCP server or, for the plugins named in the `SUPERSET_HOSTED_PLUGINS` constant,
serves them from `packages/trpc/src/router/plugins/servers/`. A release is the git tag
`<name>@<version>` on this repo — that tree is what a host
downloads — and `packages/shared/src/plugins/manifests.generated.ts` is the bundle the API resolves
against, which is generated and must never be hand-edited. Change the source, then
`paradev plugins publish <name> --bump patch`, which rewrites the marketplace entry in
`.agent-marketplace.json` and the generated manifests; merging to main tags it. `bun run check:plugins` is what CI
runs to catch a change that skipped that step; run it before pushing.

Installed plugins are recorded once per machine in
`$SUPERSET_HOME_DIR/plugins/installed_plugins.json` (`SUPERSET_HOME` is the CLI's install prefix and
means nothing here). Every provisioner reads that one file — the desktop at boot, `plugins sync`,
the host-service — because provisioning is declarative and reaps whatever is absent from the desired
set. A caller that passes its own list instead makes the last writer delete the others' skills.
Details: `docs/plugins.md`.

## Orchestrating agents and workspaces

When work wants a fresh isolated environment, a parallel agent, or a long-running job, reach for the
`paradev` CLI instead of hand-rolling git worktrees or doing it all serially in this one. It's
already on `PATH` in Paradev terminals, and we dogfood it. `superset` is an alias for the same
binary and must keep working; write `paradev` in help text and docs here. Code that runs the CLI
on another machine or from a released build's files still calls `superset`.

Replace the capitalized placeholders before running these:

```bash
paradev ws create --local --project PROJECT_ID --name NAME --branch BRANCH --agent claude --prompt "..."
paradev agents create --local --workspace WORKSPACE_ID --agent claude --prompt "..."
paradev ws list --local
paradev terminals read --local --workspace WORKSPACE_ID --terminal TERMINAL_ID
paradev ws archive --local WORKSPACE_ID
```

In order: an isolated workspace with an agent already working in it, another agent in an existing
workspace, what's running, what an agent is doing right now, and cleanup when you're done.

Prefer the same project as the current workspace unless stated otherwise: another project or a
project-less `--session` only when the user says so. `paradev ws get --local --json | jq -r .projectId`
gives the id, and `ws create --local` defaults to it when `--project` is omitted.

Those agents run in terminals. A user who asks for a new *session* or a *chat* means a chat agent
session, which is a different namespace: use `paradev sessions`, not `agents create` or
`terminals`. `terminals read` cannot read a chat session; prompt one with `sessions send`.

```bash
paradev sessions create --local --workspace WORKSPACE_ID --agent claude --prompt "..."
paradev sessions list --local --workspace WORKSPACE_ID
paradev sessions read --local --workspace WORKSPACE_ID --session SESSION_ID
paradev sessions send --local --workspace WORKSPACE_ID --session SESSION_ID --prompt "..."
paradev sessions close --local --workspace WORKSPACE_ID --session SESSION_ID
```

`resume`, `open`, and `import`, and which agents chat supports: `docs/agent-tooling.md`.

Spawning several related workspaces? Add `--tag SOME_TAG` (repeatable) to `ws create` — tagged
workspaces group into a sidebar folder of that name automatically, so a batch files itself instead
of scattering across the project. `ws list --local --tag SOME_TAG` filters to them, and
`ws update WORKSPACE_ID --tag ...` retags (`--clear-tags` ungroups). Automation-created workspaces
are tagged `automation` by default and collect in an "automation" folder.

`paradev schema` prints every command, option and argument as JSON; read it with `jq` to learn the
rest (tasks, automations, hosts, settings) instead of parsing `--help` text. To check only that a
command exists, the exit code of `paradev <command> --help` is enough. Details and the version
caveat: `docs/agent-tooling.md`.

```bash
paradev schema | jq '.commands[] | select(.path==["terminals"]) | .commands[] | {path, options: [.options[].name]}'
```

Pass `--json` for parsable output; it's on by default under agent environments.

## Internationalization

User-facing strings use Lingui macros with the English text as the message id —
`<Trans>Text</Trans>` or `useLingui()`'s `t({ message })` in React, `i18n._(msg({ message }))`
outside React (Electron main). Identical English with different meanings gets a `context`
so it translates separately. Numbers, currencies, and dates go through
`@superset/i18n/format` helpers, never `new Intl.*("en-US")` or `toLocale*` with a hardcoded
locale. After adding or changing strings, run `bun run check:i18n` (CI enforces it): it
regenerates the catalogs and lists every untranslated message per locale. Write those
translations yourself into each `locales/<locale>/messages.po` and commit the catalogs with
the change — nothing on CI fills translations for you. If the English wording can still change,
write the translations when it is settled, and before you push: each edit to an English string
needs a new translation in every locale. Conventions: `packages/i18n/README.md`;
terms that never translate: `packages/i18n/glossary.md`.
Directories listed in `packages/i18n/test/enforced-dirs.ts` must not contain hardcoded
JSX text — add a directory there once it is fully converted. `errorMessage()` output is potentially
translated and is display-only: logs, Sentry/PostHog, and error classification use
`rawErrorMessage()` or the error object (enforced by `packages/i18n/test/display-only.test.ts`).

**Shipping locales.** `SUPPORTED_LOCALES` in `packages/i18n/src/locales.ts` is the single
source of truth — adding a locale there is what makes it appear in the Settings picker and
the optional onboarding step, and what `lingui.config.ts` must list. Every enabled locale
must be **fully translated**: `compile --strict` fails the build on a missing message, so
finish a translation before adding its locale. Native language names live in `LOCALE_LABELS`
and are never translated — someone stuck in the wrong language has to recognize their own.
Relative times use `formatRelativeTime`/`formatCompactRelativeTime`, not hand-rolled
"3d ago" helpers; `Intl` already knows every locale's wording.

Three traps worth knowing before you touch catalogs:

- **Editing English copy re-keys the message.** The text is the id, so an edit creates a
  new entry that is empty in every locale and `check:i18n` lists it. If the edit was cosmetic,
  the old translations are still in `git diff` on the catalogs to copy from.
- **Regenerate from a clean tree.** `lingui.config.ts` keeps `messages.po` deterministic:
  `orderBy: "message"` fixes entry order, and `origins: false` drops the `#:` file
  references, whose order follows filesystem traversal and differs between macOS and
  Linux. A catalog regenerated on top of local experiments will still commit noise.
- **`bun test` runs uncompiled source.** The Lingui macro rewrites `` message: `${n} items` ``
  into a placeholder message plus values at build time, so the catalog stores `{n} items`.
  Tests see neither, which is why `apps/desktop/test-setup.ts` shims the macros and `i18n._`.
  Mock that module with a Proxy, never a spread — `i18n` is a class instance and a spread
  drops `load`/`activate`.

## Animations

A looping or scroll-driven animation may only change `transform`, `opacity`, `translate`, `rotate`, `scale` or `filter`. No unused keyframes, no stylesheet with keyframes that nothing imports, no indicator built from many separately animated elements, no looping animation on an `<svg>` or icon element (Chromium cannot composite its transform; wrap it, e.g. `SpinningIcon`), no `setInterval` under 1000 ms that sets React state.
`apps/desktop/src/renderer/lib/animation-guard/` checks `apps/desktop/src/renderer`, `packages/ui/src`, `packages/panes/src`, `packages/chat-ui/src` and `apps/web/src` in the desktop `bun test` (CI job "Test").
To accept a cost on purpose, put `animation-guard-allow <rule>: <reason>` in a comment on the line above the code. Rules: `looping-paint`, `scroll-driven-paint`, `unused-keyframes`, `dead-stylesheet`, `animated-list`, `looping-svg`, `fast-state-timer`. Do not weaken the guard to get green.

## Storybook

One Storybook, `apps/storybook`, shows the stories of `packages/ui`, `packages/chat-ui`,
`packages/panes` and the desktop renderer. A story file lives next to its component.
`bun run storybook` opens it on port 6006. `bun run test:stories` renders every story in Chromium
and runs its `play` function; CI job "Stories" runs the same command. When you add or change a
component in a shared package, or a desktop component with three or more visual states, add or
update its story and run its story test. Read `docs/storybook.md` before you write a story: story
rules, titles, themes, the desktop providers, and what to do when a story cannot render.

## Plans and design notes

This repository is public. Plans, design notes, research, findings, specs and TODO lists are not
committed to any repo: publish them as an org page with `superset pages publish` (`/create-plan`
for a plan). Keep the source in `plans/local/`, which is gitignored. Do not point code, comments,
docs or PR descriptions at them.

## Comments

Never comment unless the thing can never be self-describing in the code. Name it, structure it,
or type it first; a comment is the last resort for what the code genuinely cannot say — a
constraint that lives outside the repo, or a trap the next reader would walk into. Rationale goes
in the commit message and the PR.

## Tests

CI runs every suite on each push, and the whole run is meant to stay near two minutes. A test
earns its place by catching a regression quickly.

- **No real waiting.** A test that needs more than bun's default 5 s timeout is too slow. Do not
  raise the timeout: pass the delay, clock or retry count in and test with a small value. Never
  wait for a real network or process timeout to fire.
- **One test per behaviour.** Stress, fuzz and "adversarial" suites that build many real git
  repositories or processes do not go in the repo. When a probe finds a bug, keep the one
  regression test for it.
- **Any order, clean checkout.** Each package's suite runs in one process, in an order that differs
  between machines, with no root `.env`. Do not `mock.module` a module that other files import for
  real (`env`, a client, a logger). Give the code its input instead: a parameter, a placeholder in
  the package's test preload, or a local server.
- **A flaky test is a broken test.** Fix the cause or delete it. Do not add retries or longer
  timeouts.
- **Node-only suites** (real PTYs, `node:test`) are `*.node-test.ts` files run by a turbo task, so
  they run beside the bun suites and not after them.

## Working habits

- Keep helper scripts, flows, screenshots and downloaded data in `plans/local/`. A cloud
  workspace keeps `/workspace` when it restarts, but not `/tmp`.
- To check the desktop UI, write the steps in a flow file
  (`.agents/skills/cdp-verification/SKILL.md`) and run the same file again after a later change.
  Do not send one command for each click.
- When the user has told you to push to an open PR, push each fix when the checks that you run
  before a push pass. Do manual checks after the push: a fix that is only local is not in the PR
  when it merges.
- Do not repeat a check that passed unless the code it covers changed or the user asks.
- When the user asks a question while you work, answer it in a message before you continue.

## Further reading

- `.agents/skills/`: CDP UI verification, mobile simulator verification, DB migrations, tRPC
  compatibility, ticket format, and more. Read the matching `SKILL.md` when a task fits its
  description.
- `.agents/skills/autumn/SKILL.md`: read first for anything billing.
- `docs/agent-tooling.md`: where commands, skills, and per-agent-CLI config live.
- `docs/storybook.md`: read before writing or fixing a story, or upgrading Storybook.
- `docs/plugins.md`: authoring, publishing, and installing marketplace plugins — the manifest
  contract, the credential proxy, and which files are generated.
- `docs/environment-variables.md`: read before adding an environment variable. Five places,
  and missing one fails silently.
- `docs/deploy-workflows.md`: read before writing or testing a deploy workflow step. `run:` has
  no `pipefail` by default, and production secrets exist only in GitHub.
- `packages/trpc/AGENTS.md`: read before changing any tRPC procedure, in `packages/trpc` or
  `packages/host-service`. Released desktop, mobile, and CLI builds still call it.
- `apps/desktop/AGENTS.md`: desktop specifics (notices, persisted renderer state).
- `apps/mobile/AGENTS.md`: mobile structure and iOS-only scope.

## Contributor responsibility

Contributors are responsible for every change they submit, including agent-generated code.
They must understand the changes, review the diff, and verify the behavior before requesting
review.

- Ask for clarification when a request lacks enough context to make a correct change.
- Explain changes and validation so the contributor can review and understand the result.
- Agents may write commit messages and PR descriptions, commit changes, push branches, create
  PRs, and address review feedback when authorized by the user.
- Only post replies to reviewers when the user explicitly authorizes it.
- Never claim that checks passed or behavior was verified unless it actually was.

## Code standards

- Keep code comments concise (usually 1-2 lines)
- Avoid redundant or excessive inline commentary
- Use ASD-STE100 Simplified Technical English, simple wordings

### Examples

```c++
  // Good (no comment)

  std::string module_name =
    fmt::format("{}_{:x}", name_, std::hash<std::string>{}(source_));

  // Bad (excessive comment for explicit code)

  // The module cache is keyed on this name, so it has to include the source:
  // two kernels sharing a name but not a body would otherwise both run
  // whichever was compiled first. Same fix as 3833 on the Metal side.
```

## Cursor Cloud specific instructions

Cloud agents boot Linux with Bun 1.4.3 on `/usr/local/bin/bun`. The boot script starts Docker (`sudo service docker start`; the daemon uses `fuse-overlayfs` and legacy iptables), then `docker compose up -d` from the repo root. That stack is Postgres 17, the Neon HTTP proxy on port 4444, Redis, and serverless-redis-http. Copy `.env.local.example` to `.env` when `.env` is missing. The placeholders in that file pass API env validation. No Neon, Stripe, or other third-party credentials are required.

`bun run db:migrate` does not apply this stack. drizzle-kit selects `@neondatabase/serverless` and opens a websocket, and local Postgres does not speak that protocol. Apply `packages/db/drizzle` with a direct Postgres connection (`127.0.0.1:5432`, user `postgres`, password `postgres`, database `main`), in journal order, and record each file in `drizzle.__drizzle_migrations` (sha256 of the file, `created_at` = the journal `when`). Postgres 17 does not name `NOT NULL` constraints. The `RENAME CONSTRAINT` statements in `0122_webhook_events_swap_to_short_retention.sql` and `0125_automation_events_swap_to_short_retention.sql` fail with SQLSTATE `42704`. Roll back to a savepoint and skip only those missing renames. Re-running the apply is safe: skip a migration whose `created_at` is already recorded.

Then `NODE_ENV=development bun run db:seed-dev`. Sign in as `admin@local.test` / `supersetdev` (button label: "Sign in as Local Admin (dev)" on `/sign-in`). A log line about an invalid Resend API key during seed is expected with the fake key.

Web: `http://localhost:3000`. API: `http://localhost:3001`. Start them with `bunx turbo run dev --filter=@superset/api --filter=@superset/web`. `GET http://127.0.0.1:3001/api/health` returns `database: ok` when Postgres is reachable through the proxy. Account settings at `/settings/account` show the signed-in name and email.

The desktop app is the macOS Electron product. `bun install` rebuilds its native modules. Do not launch Electron on this Linux VM. `bun run dev` also starts desktop; use the turbo filter above instead.

Lint, types, and tests: `bun run lint`, `bun run typecheck`, `bun test`. See `DEVELOPMENT.md` for the contributor setup on a machine someone owns.
