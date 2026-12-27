---
name: contribute
description: Guide open-source contributions to Paradev (formerly Superset). Use when setting up a fork, fixing a bug, adding a feature, or preparing a PR for paradevai/paradev.
argument-hint: what they want to contribute
allowed-tools: Bash(gh:*) Bash(bun:*) Bash(git:*)
---

# Contribute to Paradev

Take the user from "I want to fix/build X in Paradev" to a merge-ready PR that follows the repo's rules. If the checked-out repo has `CONTRIBUTING.md`, `DEVELOPMENT.md`, or `AGENTS.md`, those files are authoritative; read them and prefer them over this summary.

This skill is local-only: it needs `git`, `gh` and `bun` on this machine, and the Paradev MCP tools do not cover it. In a chat host without a shell, say so and do not substitute other tools.

## 1. Scope first

- Bug fixes, docs, small improvements: straight to a PR, no issue needed
- New features or larger changes: open an issue first at https://github.com/paradevai/paradev/issues/new/choose to agree on the approach before building
- Questions: Paradev Discord, not an issue

## 2. Set up

1. `gh auth status`, then fork and clone: `gh repo fork paradevai/paradev --clone` (or add a fork remote to an existing clone)
2. Best experience: add the clone as a project in the Paradev app and create a workspace per change, so contributions develop inside managed worktrees
3. In the new workspace/worktree, run `./.paradev/setup.local.sh` once (configures per-workspace ports, app identity, local services, and a seeded dev account; no external credentials needed), then `bun run dev`
4. Bun only, never npm/yarn/pnpm. Read the root `AGENTS.md` and follow it.

## 3. Make it merge-ready

- Branch from `main`; one change per PR, so unrelated finds become a second PR
- Before pushing: `bun run lint:fix`, then verify `bun run lint` exits clean (CI fails on warnings too), `bun run typecheck`, `bun run test`
- PR title must be a conventional commit (`feat(desktop): ...`, `fix(web): ...`); PRs are squash-merged with the title as the commit subject
- Include proof it works: screenshots or recordings for anything user-visible, before/after for fixes. The dev desktop app exposes CDP for clean captures; see "Capturing screenshots via CDP" in CONTRIBUTING.md
- Check "Allow edits from maintainers" and link the issue for non-trivial changes

## 4. Open it

`gh pr create` against `paradevai/paradev` `main` and fill in the PR template honestly (what you ran, what you clicked, what's covered by tests).

Follow the [CLA steps in AGENTS.md](https://github.com/paradevai/paradev/blob/main/AGENTS.md#pull-requests-require-a-contributor-license-agreement-cla)
when sharing the PR URL. If the signed-in contributor needs to sign, ask once for
their agreement to the CLA and permission to post the exact signing comment from
their account. Only post after explicit confirmation. Verify the result and report
any other unsigned authors. If the check is unavailable, share the
[signing instructions](https://github.com/paradevai/paradev/blob/main/CONTRIBUTING.md#signing-the-cla).
