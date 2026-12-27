---
name: release
description: Recommend a patch, minor, or major bump for a stable Paradev (formerly Superset) desktop release, including host-service and CLI. Use when choosing the next desktop version, reviewing what will ship, or preparing a desktop release.
---

# Stable desktop release

Read the [release runbook](../../../scripts/release/README.md) first. For
CLI-only hotfixes, mobile releases or [canary builds](../../commands/canaryrelease.md),
use their separate instructions and stop this workflow.

## Review what will ship

1. From the repo root, verify that `origin` and `gh` target the same upstream
   repository. Pin the requested commit to a full SHA. Default to the current
   tip of `origin/main` after fetching it. Exclude uncommitted changes.
2. Find the highest **published**, non-prerelease `desktop-vX.Y.Z` on GitHub.
   Also check remote tags for versions already taken, including drafts.

   ```sh
   gh release list --exclude-drafts --exclude-pre-releases --limit 100 \
     --json tagName --jq '.[].tagName' |
     grep -E '^desktop-v[0-9]+\.[0-9]+\.[0-9]+$' | sort -Vr | head -1
   git ls-remote --refs --sort=-version:refname origin 'refs/tags/desktop-v*' 'refs/tags/cli-v*' |
     grep -E 'refs/tags/(desktop|cli)-v[0-9]+\.[0-9]+\.[0-9]+$'
   ```

   Fetch missing refs. Check higher desktop tags with `gh release view <tag>`.
   If the list omits the last stable release, page back further. If the
   baseline is unclear or a newer desktop draft exists, report it and
   resolve the release target before cutting another.
3. Check `git rev-parse --is-shallow-repository` before using history. If true,
   run `git fetch --unshallow origin` or deepen until the target and baseline
   have a common ancestor and the daemon version change below has a parent.
   A shallow boundary can look like a version bump. If the required history
   is unavailable, report the gap and stop.
4. Use `git log --oneline <base>..<sha>` to find PRs. Inspect their descriptions
   and the net changes with `git diff <base> <sha>`. A release branch can have
   a separate bump commit, so a merge-base diff can miss changes. Include
   shared dependencies, packaging and client compatibility. Check any newer
   CLI hotfix against the target for fixes that would be lost.
5. Find the last daemon version change. The tool's guard checks the last
   manifest edit, which can be a dependency update.

   ```sh
   git log -1 -G '^[[:space:]]*"version":' --format=%H <sha> -- packages/pty-daemon/package.json
   ```

   Verify the version changed against that commit's parent. Also get the
   guard's baseline with `git log -1 --format=%H <sha> -- packages/pty-daemon/package.json`.
   Run `git diff <commit> <sha> -- packages/pty-daemon/src` from each distinct
   baseline. If either diff shows changes, include `--daemon` and explain
   which comparison requires the independent patch bump.

## Recommend one version

Choose the highest impact still present in the diff. Commit prefixes are
clues. Ignore reverted work and changes outside the shipped bundle.

| Bump | Evidence |
| --- | --- |
| Major | Existing users or integrations must change how they work, e.g. a removed CLI flag, incompatible protocol, or required manual migration. Identify who breaks and how. |
| Minor | A new backward-compatible capability, such as an optional CLI flag or a new desktop setting. |
| Patch | Compatible fixes, performance improvements or internal changes with no new capability. |

If nothing ships, recommend skipping the release and stop. Flag uncertain
compatibility and missing hotfixes for review before proceeding.

Increment the published desktop version and reset lower fields to zero.
Choose a plain version above both streams. For example, with desktop `1.4.2`
and CLI `1.4.3`, a patch is `1.4.4`, a minor is `1.5.0`, and a major is
`2.0.0`. The lockstep workflow skips an existing CLI tag.

## Hand off to the release tool

Check `git show <sha>:apps/desktop/package.json`. If the target already has
the proposed version, the tool skips all bumps (even with `--daemon`) and
the bump PR. In that case, stop if the CLI or host-service version differs or the daemon
still needs a bump.

Show the baseline, pinned SHA, recommended version and bump type, decisive
PRs or commits, compatibility risks, and exact draft command. For advice
only, stop here.

```sh
bun run release desktop <version> <sha> [--daemon]
```

Run only when the user has approved cutting a draft for that version and
SHA. Recheck the runbook prerequisites and both remote tags first. Check
the remote branch `release-desktop-v<version>-<first 9 SHA characters>`
too. The tool deletes it before pushing. Stop on any collision.

Run the command once in a background terminal and monitor it through the
build. It pushes a dedicated branch and tag. Follow the [CLA check](../../../AGENTS.md#cla-check)
for any bump PR. Share the PR, build and draft links as they appear. If the
command fails or loses contact, check GitHub, report what was created and
stop. Publish, merge or replace a tag only on explicit request.
