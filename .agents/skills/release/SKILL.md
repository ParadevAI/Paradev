---
name: release
description: Recommend a patch, minor, or major version for the next stable Paradev desktop, host-service, and CLI release from the changes that will ship. Use when choosing a version, reviewing unreleased changes, or cutting a desktop release.
---

# Stable desktop release

Read the [release runbook](../../../scripts/release/README.md) first. Use its
separate flows for a CLI-only hotfix or mobile release. Use `/canaryrelease`
for a rolling internal build.

## Review what will ship

1. Pin the requested commit to a full SHA. Default to the current tip of
   `origin/main` after fetching it. Exclude uncommitted changes.
2. Find the highest **published**, non-prerelease `desktop-vX.Y.Z` on GitHub.
   Also check remote tags for versions already taken, including drafts.

   ```sh
   gh release list --exclude-drafts --exclude-pre-releases --limit 100 \
     --json tagName --jq '.[].tagName' |
     grep -E '^desktop-v[0-9]+\.[0-9]+\.[0-9]+$' | sort -Vr | head -1
   git ls-remote --refs --sort=-version:refname origin 'refs/tags/desktop-v*' 'refs/tags/cli-v*' |
     grep -E 'refs/tags/(desktop|cli)-v[0-9]+\.[0-9]+\.[0-9]+$'
   ```

   Fetch missing refs. Check any higher desktop tag with `gh release view`.
   If the baseline is unclear or a newer desktop draft exists, report it
   and resolve the release target before cutting another.
3. Use `git log --oneline <base>..<sha>` to find PRs. Inspect their descriptions
   and the net changes with `git diff <base> <sha>`. A release branch can have
   a separate bump commit, so a merge-base diff can miss changes. Include
   shared dependencies, packaging and client compatibility. Check any newer
   CLI hotfix against the target for fixes that would be lost.
4. Match the daemon guard in `scripts/release/lib.ts`. Find the last manifest
   change with `git log -1 --format=%H <sha> -- packages/pty-daemon/package.json`.
   If `git diff <that-commit> <sha> -- packages/pty-daemon/src` shows changes,
   include `--daemon` to bump its independent patch version.

## Recommend one version

Choose the highest impact still present in the diff. Commit prefixes are
clues. Ignore reverted work and changes outside the shipped bundle.

| Bump | Evidence |
| --- | --- |
| Major | Existing users or integrations must change how they work, e.g. a removed CLI flag, incompatible protocol, or required manual migration. Identify who breaks and how. |
| Minor | A new backward-compatible capability, such as an optional CLI flag or a new desktop setting. |
| Patch | Compatible fixes, performance improvements or internal changes with no new capability. |

If nothing ships, recommend skipping the release. Flag uncertain compatibility
and missing hotfixes for review before proceeding.

Increment the published desktop version and reset lower fields to zero.
Choose a plain version above both streams. For example, with desktop `1.4.2`
and CLI `1.4.3`, a patch is `1.4.4`, a minor is `1.5.0`, and a major is
`2.0.0`. The lockstep workflow skips an existing CLI tag.

## Hand off to the release tool

Show the baseline, pinned SHA, recommended version and bump type, decisive
PRs or commits, compatibility risks, and exact draft command. For advice
only, stop here. For a release, get approval for the version and SHA before
running the command unless the user already approved both.

```sh
bun run release desktop <version> <sha> [--daemon]
```

Recheck remote tags and the runbook prerequisites before running. Stop on
a collision or failed build. The tool pushes a dedicated branch and tag and
opens a bump PR. Follow the repo's CLA check and share the PR, build and
draft links. Publish, merge or replace a tag only on explicit request.
