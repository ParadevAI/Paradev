# Releasing

The release toolchain is `scripts/release/*.ts` (TypeScript, run by Bun — no build
step). One entry point: **`bun run release`**.

## Model

- **desktop == host-service == cli** at each desktop release — one unified plain
  version, enforced by `bun run check:versions` (CI-gated). Publishing a desktop
  release fires `release-cli-lockstep.yml`, which tags the matching plain
  `cli-v<version>` so the standalone CLI ships in lockstep automatically.
- **CLI hotfixes lead by a patch.** Between desktop releases, a CLI-only fix bumps
  a plain patch above the current CLI (`1.14.1 → 1.14.2`), within desktop's minor
  line, until the next desktop release catches up.
- **No prerelease suffixes.** A suffix sorts *below* the release (so `superset
  update` won't deliver it) and fails the host-service min-version floor
  (`semver.satisfies` excludes prereleases). Everything stays plain.
- **pty-daemon** is on its own `0.x` track, bumped only with `--daemon`.
- **API status floors.** The API sends old cloud workspace status names to clients
  below `SLEEP_STATUS_CLIENT_FLOORS` in
  `packages/trpc/src/router/cloud-workspace/client-status.ts` (desktop/CLI 2.0.10,
  mobile 1.2.3, SDK 0.0.1-alpha.13), so a build at or above a floor must contain
  #9800, and an older-code hotfix must never be numbered into that range.

## Commands

| Command | When |
| --- | --- |
| `bun run release` | Interactive menu (TTY only). |
| `bun run release desktop [version]` | New app release. Moves desktop + host-service + cli together + publishes matching `cli-v`. Draft by default. |
| `bun run release cli [version]` | CLI-only hotfix **between** desktop releases → plain patch above the current CLI. |
| `… --daemon` | Also ship a pty-daemon fix (patch-bumps it on `0.x`). |
| `bun run release check` | Verify versions are unified (exit 1 on drift). |
| `bun run release mobile` | Mobile store release: builds iOS and Android on EAS from `main`. See `apps/mobile/RELEASE.md`. |
| `bun run release mobile review --whats-new "…"` | Sends the uploaded iOS build to App Review. |

`version` for a desktop release is `MAJOR.MINOR.PATCH` (or omit for the
patch/minor/major menu). See `bun run release desktop --help`.

## Cut from a release branch (not `main`)

Releases are cut on a **dedicated release branch**, not on `main` and not on your
feature branch. Two ways:

**A — release a specific commit (canary-style).** Provisions an ephemeral release
branch from the commit in a worktree, applies the version bump there, tags,
pushes, and opens the bump PR; your working tree is untouched:

```bash
bun run release desktop 1.15.0 <commit-sha>   # commit to release (e.g. a main SHA)
```

**B — from a release branch you're on.** Bumps the version, pushes the branch,
opens a PR, and tags:

```bash
git switch -c release-1.15.0
bun run release desktop 1.15.0
```

Either way, the `desktop-v<version>` tag triggers `release-desktop.yml`, and both
open a `chore(desktop): bump version to <version>` PR into `main` — merge it (or
pass `--merge`) so `main` carries the released version. Leaving it unmerged only
drifts `main`'s `package.json`: the next release reads the latest `desktop-v` tag,
not `package.json`.

## Desktop: draft → publish

Draft by default — nothing reaches users until you publish. Review the draft, then:

```bash
gh release edit desktop-v1.15.0 --draft=false      # publish
# or in one shot:
bun run release desktop 1.15.0 --publish [--merge] # auto-publish (+ merge the PR)
```

Once published (non-draft), it becomes `/releases/latest`, which the desktop
auto-updater reads. Publishing (either way) also triggers
`release-cli-lockstep.yml`, which tags `cli-v<version>` and ships the matching
standalone CLI — no manual CLI step.

## Before the first release with Paradev archive names

Coordinate the installer and documentation deploy with publication. The new
installer needs the `cli-v2-latest/version.txt` manifest and fails closed until
it exists. The release workflow retires `cli-latest` including all its old
rolling archives. Never republish those archives or rerun a historical
workflow that would recreate the old feed. Keep historical version tags for
`--migrate-from` comparisons. Check both CLI names and an old binary against
the published feed before announcing the release.
The App Store review host runs its own copy of `/opt/review-host/update.sh`.
Before publishing the first `paradev-<target>.tar.gz` archives, refresh that
copy with `apps/review-host/update.sh` from the release checkout. Verify the
files match before triggering the update. The updated script accepts both
archive names.

Include `--daemon` when cutting the first versioned CLI release. Terminal
daemons now retain their running release and resolve the active runtime on
handoff. Publish only the new archive names so old updaters stop before
replacing the install directory.

## After publishing: rebuild the App Store review host

`superset-review-host` (GCP, `us-west1-b`) updates itself — an automation on
`release.published`, with a 6h timer behind it — so this is normally nothing to
do. To force it early, or if the automation is paused:

```bash
gcloud compute ssh superset-review-host --zone=us-west1-b --command \
  'sudo SUPERSET_VERSION=<version> bash /opt/review-host/update.sh'
```

Nothing did this for three weeks, which is how the box sat on 1.22.0 from
2026-08-14 to 2026-09-05 while the app shipped 1.26.0, 404ing on seven procedures
the mobile app calls — with no upgrade prompt, because it still cleared
`MIN_HOST_SERVICE_VERSION`.

## When the daemon guard blocks

```
✗ pty-daemon/src changed since its last version bump … but this release
  doesn't bump the daemon.
```

The daemon changed but you're not bumping it → old daemons won't update. Re-run
with `--daemon` (for a desktop release you can instead ship the daemon fix via
`bun run release cli --daemon`).

## Re-cut / clean up a release

```bash
gh release delete cli-v1.14.0-2 --yes --cleanup-tag   # delete release + remote tag
git tag -d cli-v1.14.0-2                               # delete local tag
# then re-run the release, or pass --republish (desktop) to recreate the same version
```

Re-cutting an **older** `cli-v` tag is safe: `release-cli.yml` only moves the
rolling `cli-v2-latest` pointer (and Homebrew) forward, never backward.

## Agent / non-interactive

Every action is reachable via flags; prompts only fire on a TTY. Pass a version
explicitly and add `--republish` to skip the tag-exists prompt. Flows also export
`runDesktop(args)` / `runCli(args)` for programmatic use.

## Prerequisites

- Run from the monorepo root.
- `gh` installed and authenticated (`gh auth status`).
