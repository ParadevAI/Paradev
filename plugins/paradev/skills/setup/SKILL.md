---
name: setup
description: Make a repository Paradev (formerly Superset)-ready by writing .paradev/config.toml (install, setup, terminals, archive, ports) so every new workspace, local or cloud, comes up configured, converting an old config.json, then verifying with a real workspace. Use when the user wants to set up a project or repo for Paradev, configure workspace setup scripts, convert config.json to config.toml, or fix a failing workspace setup ("new workspaces don't have node_modules", "my .env is missing in workspaces", "setup script isn't running").
argument-hint: optional notes about the project's setup needs
allowed-tools: Bash(superset:*) Bash(paradev:*)
---

# Paradev Project Setup

If `paradev` is not found, run the same command as `superset`, or update the CLI.

This skill is local-only: its steps need the paradev CLI on this machine, and the Paradev MCP tools do not cover them. In a chat host without a shell, say so and do not substitute other tools.

Goal: every new workspace for this repo, a local worktree or a cloud box, comes up ready, with dependencies installed, env present and services reachable, without manual steps.

## 1. Inspect the repo

Work out what a fresh workspace needs, and ask about anything ambiguous:

- Package manager and install command (lockfiles decide: bun/pnpm/yarn/npm, cargo, uv, ...)
- Env files: `.env` is usually gitignored, so a new worktree needs it copied from the main checkout or generated from `.env.example`
- Services (docker-compose, databases), the dev command and its ports
- Monorepo layout (does a step need a `cwd`?)
- Where the config lives. New repos use `.paradev/`. A repo set up before the rename has it in `.superset/`, which Paradev still reads: keep editing it there (a `.paradev/` folder holding only pdev's `settings.json`, `agents/` or `prompts/` does not count). Note what is already there: `config.toml`, or the old `config.json`, `config.local.json` and `ports.json`

## 2. Write `config.toml`

In the folder from step 1 (`.paradev/` for a new repo; for a repo still on `.superset/`, read `.superset/` wherever the examples below say `.paradev/`). Moving an existing `.superset/` to `.paradev/` is optional; do it only if the user asks, in one commit: move its files into `.paradev/` (keep pdev's files already there; `git mv .superset .paradev` is only right when `.paradev/` doesn't exist), and change `./.superset/` paths in the config's commands and in scripts to `./.paradev/`.

**If the repo still has `config.json`, convert it.** `config.json` is the old format: Paradev reads `config.toml` first and ignores `config.json` when both exist. Tell the user, translate it, and delete `config.json` and `ports.json` in the same change.

| `config.json` | `config.toml` |
|---|---|
| `setup` | `[setup]` |
| `teardown` | `[archive]` (outside cleanup only, see below) |
| `run` | `[terminals.dev]` with `default = true` |
| `cwd` | `cwd` on each table |
| `<key>.sh` in the config folder, found by name | written out in `run` |
| `config.local.json` with `before`/`after` | `config.local.toml` with full `run` lists |

The format:

```toml
[install]                     # cacheable prep, no per-workspace state
run = ["bun install"]

[setup]                       # get this workspace ready
run = ["./.paradev/setup.sh"]

[setup.cloud]                 # replaces keys of [setup] in the cloud
run = ["./.paradev/setup.cloud.sh"]

[terminals.dev]               # long-running
run = "bun dev"
default = true

[archive]                     # outside cleanup only
run = ["docker compose down"]

[ports.web]
default = 3000
label = "Web"
preview = true                # cloud: gets a preview URL
```

When each table runs:

| Table | Local | Cloud |
|---|---|---|
| `[install]` | before `setup`, at creation | only when the environment is built (see below), never on boot |
| `[setup]` | once, at creation | on every boot and resume, so it must be safe to run again |
| `[terminals.<name>]` | the Run button starts the first `default` one | the first `default` one starts on boot, after `setup` |
| `[archive]` | before the worktree is removed | at archive, before the box stops; never blocks the archive |
| `[ports.<name>]` | | `default` is the port; `preview = true` publishes it (at most 13) |

Rules:

- `run` is a string or an array of commands. An array usually runs as one line, its commands joined with ` && ` in one shell: it stops at the first failure, a `cd` stays for the commands after it, and a `||` applies to all the commands before it, so it can hide their failure. Do not rely on that: a cloud build runs `[install]` as a script with one command on each line, and when `[install]` and `[setup]` have different `cwd` values, each command runs in its own shell. Write each command on one line and make it complete in itself: put a `cd` and the commands that need it in one entry, such as `(cd apps/web && npm install)`, and put a command that has a `||` in `( ... )`. `run = []` turns a table off.
- Only the first `[terminals.<name>]` that has `default = true` starts. If the project has more than one process, start them all from that terminal.
- `[x.cloud]` and `[x.local]` are merged key by key over `[x]` in that environment.
- Names match `^[a-z][a-z0-9_]*$`. Unknown keys are errors.
- Every step gets `SUPERSET_ENV` (`local` or `cloud`), `SUPERSET_WORKSPACE_NAME` and, locally, `SUPERSET_ROOT_PATH` (the main checkout). Per-port variables are not set yet: do not rely on `SUPERSET_PORT_<NAME>`.
- Keep `setup` idempotent and fast; put workspace-independent installs in `[install]`.
- `[archive]` is for outside resources (a database branch, `docker compose down`). Paradev already stops processes and deletes the worktree.
- Copy secrets and `.env` from the main checkout (`$SUPERSET_ROOT_PATH`) at setup time; never commit them.
- Personal tweaks go in `config.local.toml`, next to `config.toml` in the main checkout. It is gitignored, applies to every worktree, is merged over the shared file, and the cloud never reads it.

In the cloud, an environment can store its own `config.toml` on Paradev: run `paradev environments update <env> --config .paradev/config.toml`, or fill in its fields on the environment's page in Settings → Environments. While the environment has no config of its own, its builds and boxes read this repository file; once it has one, they run that instead, so store it again after changing this file. Leave `[mcp]` out of this file: it belongs in the environment's config only. The paradev:environment skill sets one up end to end.

In the cloud, `[install]` builds the environment's snapshot, which every new cloud workspace starts from:

- A build runs when someone presses Rebuild environment on the environment's page or runs `paradev environments rebuild <env>`, and once a day on paid plans, so the snapshot follows the base branch. A failed build keeps the previous snapshot.
- It runs the environment's config (or, while the environment has none, the primary repository's `.paradev/config.toml`) from the primary repository's root (or its `cwd`), on the base branch at its latest commit, with the environment's variables and `SUPERSET_ENV=cloud`. There is no workspace: no `SUPERSET_WORKSPACE_NAME`, no database branch, no `.env`.
- The whole build must finish in 10 minutes, and `[install]` must be idempotent: a build usually runs on top of the previous snapshot.
- Put everything a box needs that does not depend on one workspace in `[install]` or `[install.cloud]`: dependencies, runtimes (`mise use -g node@22`), CLIs, browsers (`playwright install chromium`), generated code, a seeded local test database. `[setup.cloud]` is only for per-workspace state (a database branch, `.env`), because it runs on every boot and resume.

Show the user the proposed files and get explicit approval before writing.

## 3. Ship it

Commit the change on a branch. If there is no open pull request for it, offer to open one, and ask before pushing. New local workspaces read `config.toml` from their own branch, so it applies to the whole team once it is on the base branch. For cloud workspaces, store it on the environment as described above.

## 4. Verify for real

Create a throwaway workspace with `paradev workspaces create --local --project <id> --name "setup-test" --branch setup-test --base-branch <the branch from step 3>` and watch the "Workspace Setup" terminal output. Fix and repeat until it completes cleanly, then delete the test workspace with `paradev workspaces delete --local <id>` and its branch with `git branch -D setup-test`. Setup is not done until a real workspace boots green.
