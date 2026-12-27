# Linux desktop releases

Desktop builds produce AppImage, deb, RPM and Arch packages for x64 and ARM64.
The current minimums are glibc 2.35 and GLIBCXX 3.4.30. Alpine and other
musl systems need a glibc environment.

A desktop release makes the AppImage, deb and RPM available on GitHub.
Arch builds stay in Actions artifacts until signed repository publication.
Install them through pacman with the repository enabled. A standalone package
is foreign to pacman, and AUR helpers can replace it with a same-named package.
**Publishing the signed package repositories is a separate, manual action.**
A merge, a tag push, a scheduled Canary build or a draft release cannot run
the repository publisher. For installation see [Installation after publication](#installation-after-publication).

## Release operator

### One-time setup

1. Provision two private R2 buckets, `paradev-linux-stable` and
   `paradev-linux-canary`. Disable public bucket URLs and automatic expiration.
   Give each publisher an R2 Object Read and Write credential for that bucket
   alone. Keep the existing CDN and production credentials separate.
2. Review [the Worker](registry/worker.mjs) and [its bindings](registry/wrangler.jsonc).
   Check the bundle from the repo root with the following dry run.

   ```sh
   bun run --cwd apps/gate wrangler deploy --config ../../scripts/linux-repositories/registry/wrangler.jsonc --dry-run
   ```

   After approval, deploy the Worker in the account that owns both buckets.
   Attach a dedicated HTTPS hostname for each channel. APT pins by host, so
   do not share a hostname with another package source. Keep the Worker
   in control of caching. It serves GET and HEAD on `/stable/` and `/canary/`,
   including range requests. A channel returns 404 until its first promotion.
   Keep the bucket bindings and infrastructure permissions out of the build jobs.
3. Create GitHub environments `linux-stable` and `linux-canary`. Allow only
   the `main` branch, no tags. Set required reviewers for publication. Keep
   `linux-dry-run` empty. Use distinct signing keys per channel. Store each
   primary key and recovery material offline under team control, test recovery,
   and give Actions only a signing subkey. Publish the primary fingerprint
   through an independent trusted channel before asking anyone to trust it.
4. Set the following secrets on each channel's own environment. Missing required
   values stop publication. No Linux secrets belong in `Production` or `canary`.

| Secret | Value |
| --- | --- |
| `LINUX_PACKAGE_BUCKET` | The channel's private bucket name |
| `LINUX_PACKAGE_URL` | Channel's Worker origin, e.g. `https://packages.example.invalid` without a path |
| `LINUX_PACKAGE_ENDPOINT` | R2 S3 endpoint, e.g. `https://ACCOUNT_ID.r2.cloudflarestorage.com` |
| `LINUX_PACKAGE_ACCESS_KEY_ID`, `LINUX_PACKAGE_SECRET_ACCESS_KEY` | Bucket-specific credentials |
| `LINUX_PACKAGE_SIGNING_KEY` | ASCII-armored RSA secret subkey export for unattended GnuPG signing |
| `LINUX_PACKAGE_FINGERPRINT` | Uppercase 40-digit primary fingerprint |
| `LINUX_AUR_SSH_KEY` | Optional private key for an authorized maintainer of this channel's AUR package |
| `LINUX_AUR_KNOWN_HOSTS` | Independently verified SSH known hosts entry for aur.archlinux.org, required with the AUR key |

Leave the AUR key unset until ownership and maintainer access are confirmed.
The signed pacman repository works independently. With the key configured,
the last step pushes only `PKGBUILD` and `.SRCINFO` to `paradev-bin` or
`paradev-canary-bin`. The recipe is also served under the channel's `aur/` path.

### Verify and promote a release

1. Record the numeric Actions run ID of the successful **Release Desktop App**
   tag push for the latest published `desktop-vX.Y.Z`, or **Release Desktop Canary**
   for the current `desktop-canary` built on `main`. The receipt
   `linux-release-<attempt>` contains the release ID, tag and six package
   checksums and expires after 30 days. The two `linux-<arch>-pacman` artifacts
   are required for promotion and expire after 30 days on Stable or 7 days on
   Canary. If the receipt job fails, use **Re-run failed jobs** to record it
   without recreating the release. Drafts, builds without a receipt and
   superseded releases are ineligible. The **test_linux** option in the Canary
   workflow builds artifacts only. It cannot produce a publication receipt.
2. Run **Publish Linux packages** on `main` with that `run_id`. Leave **apply**
   unchecked. The workflow verifies the source run, commit, release ID and
   hashes of four release assets and two Arch build artifacts. It tests installs
   on Ubuntu and Fedora on both architectures,
   plus Debian, Arch, openSUSE and Nix on x64. It builds indexes and recipes
   using a disposable key without writing to storage or AUR.
3. Review the results. Only when ready to distribute, run the same workflow
   with the same ID and **apply** checked. Approve the matching channel.
   The workflow repeats the tests, signs the packages and metadata, then
   confirms the release still matches. Wait for the promotion to finish before
   publishing a newer Stable release on GitHub. Verify a clean install from
   the published channel before announcing it.

The publisher reads back every object and checks the candidate through the
Worker using a per-attempt header. Ordinary clients keep the previous indexes
throughout verification. The publisher rechecks the tag commit, release ID,
latest Stable status and package hashes. A conditional write to `current.json`
switches all indexes and detached signatures together. GitHub and R2 cannot
commit together, so the job checks GitHub again after activation. If it reports
an active channel with an unconfirmed release, inspect GitHub and the live
channel. Retry the same release if still current or promote the newer one.
A client spanning a switch can retry a failed signature check.
The Worker serves files from the active snapshot. Entries in `published/`
point to the snapshot that first served each older file. Keep these records,
historical packages, signatures, APT by-hash indexes and versioned Nix inputs
for cached lists and pinned configurations.

If a job stops before activation, the Worker ignores its leftover candidate.
Each retry writes a new snapshot, so unused files cannot block a corrected build.
A new channel stays unavailable. The previous pointer is also saved privately
in `snapshots/<generation>/previous.json` within the channel. Inspect the public
endpoints and retry the same run ID while it remains current. If the channel
has moved on, use the current release.

If the optional AUR push fails after activation, use **Re-run failed jobs** on
the original **Publish Linux packages** run while the release is current.
[GitHub keeps the original commit](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)
for a rerun. A fresh dispatch on a newer `main` may produce a different recipe.
The retry verifies the live snapshot and requires identical `PKGBUILD` and
`.SRCINFO` files. If they cannot be reproduced, promote a higher version.
Never overwrite published bytes or downgrade a channel.
Ship a higher version for a correction. A change of key or public URL requires
a separate trust migration.

### Local checks

Use Ubuntu 24.04 with apt-utils, dpkg-dev, gnupg, rpm, createrepo-c, file,
jq and libarchive-tools. Run the Arch test in an isolated Arch base-devel
container as shown in [the PR checks](../../.github/workflows/test-linux-packages.yml).

```sh
bash scripts/linux-repositories/test.sh
bash scripts/linux-repositories/test-release.sh
bash scripts/linux-repositories/test-publish.sh
bun test ./scripts/linux-repositories/registry
```

## Installation after publication

Use the URL and fingerprint announced for your channel. **The values below
are placeholders.** If the repository has not been announced, use the GitHub
AppImage, deb or RPM download. A standalone RPM needs manual updates until
you add a repository. A standalone deb or writable AppImage supports in-app updates.
For a read-only AppImage, use the tool that installed it or replace it manually.

Pick one channel. The examples use Stable. For Canary set `channel=canary` and
`package=paradev-canary`. Quit any standalone AppImage before switching. Check
the Exec line of custom launchers in `~/.local/share/applications` so you
open the packaged version. The packages leave your user data in place.

### Repository key for pacman, APT, RPM and Nix

Set `base` to the public HTTPS origin and `fingerprint` to the independently
verified uppercase primary fingerprint. Run in Bash and keep the same shell
for your distribution's instructions. Stop if any command fails. Only add a
source you trust to install system software. Package filters limit package
selection, but installation scripts run as root.

```bash
channel=stable
package=paradev
base=https://packages.example.invalid
fingerprint=REPLACE_WITH_VERIFIED_FINGERPRINT
(
  set -euo pipefail
  [[ $fingerprint =~ ^[0-9A-F]{40}$ && $base =~ ^https://[A-Za-z0-9.-]+$ ]]
  key=$(mktemp)
  trap 'rm -f "$key"' EXIT
  curl -fsS "$base/$channel/paradev.asc" -o "$key"
  actual=$(gpg --batch --show-keys --with-colons "$key" | awk -F: '$1=="pub"{primary=1} primary && $1=="fpr"{print $10; primary=0}')
  test "$actual" = "$fingerprint"
  sudo install -Dm644 "$key" "/etc/paradev/$package.asc"
)
```

### Arch and Omarchy

Local signing trusts the key across pacman. Check for an existing Paradev
entry in `pacman.conf` before adding a new one. Keep the literal `$arch`.

```bash
sudo pacman-key --add "/etc/paradev/$package.asc"
sudo pacman-key --lsign-key "$fingerprint"
printf '[%s]\nSigLevel = Required DatabaseRequired\nServer = %s/%s/arch/$arch\n' \
  "$package" "$base" "$channel" | sudo tee "/etc/pacman.d/$package.conf"
if ! pacman-conf --repo-list | grep -Fxq "$package"; then
  printf '\nInclude = /etc/pacman.d/%s.conf\n' "$package" | sudo tee -a /etc/pacman.conf
fi
```

On **Omarchy**, `omarchy refresh pacman` can replace `pacman.conf` during
a channel switch or reinstall. This hook restores the include before the
next package transaction. It runs only while the repository file exists.

```bash
(
  set -euo pipefail
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  cat > "$tmp/$package" <<'HOOK'
#!/bin/bash
set -euo pipefail
name=${0##*/}
case "$name" in paradev|paradev-canary) ;; *) exit 1 ;; esac
file=/etc/pacman.d/$name.conf
if [[ -f $file ]] && ! pacman-conf --repo-list | grep -Fxq "$name"; then
  printf '\nInclude = %s\n' "$file" | sudo tee -a /etc/pacman.conf
fi
HOOK
  omarchy hook install pre-refresh-pacman "$tmp/$package"
)
omarchy update
omarchy pkg add "$package-bin"
```

Future `omarchy update` runs include Paradev. On other Arch systems use
`sudo pacman -Syu "$package-bin"` for the first install and upgrade normally.

Keep the pacman source enabled while the package is installed. Without it,
Omarchy can look for a replacement in the AUR. Only use the AUR after Paradev
has confirmed the package and its maintainer. To choose that source, skip the
pacman setup, review the recipe, and run `omarchy pkg aur add paradev-bin`
or `omarchy pkg aur add paradev-canary-bin`.

### Ubuntu, Debian and derivatives

Upgrade an older Canary deb before adding Stable if both share the old launcher.
If you have a standalone deb, quit Paradev completely before adding the source.
Let any pending in-app install finish, then quit again if it restarts.
Wait until the channel offers at least your installed version. Relaunch only
after refreshing the index and installing through APT.

Before installing or upgrading a deb, run `ls -ld "/usr/bin/$package-desktop"`.
An absent launcher is fine. Stable links to `/opt/Superset/superset`. Canary
links to `/opt/Superset Canary/superset-canary` or, on older installs, to
`/opt/Superset Canary/superset`.

If anything else occupies that path, stop. Check for a registered owner with
`dpkg-query -S "/usr/bin/$package-desktop"`. A script may have created the
entry without registering it. Have its owner relocate it before continuing.
If dpkg already reported `File exists` for that launcher, run
`sudo dpkg --configure "$package"` once the path is free.

Use the dedicated hostname for your channel. Add the preferences file before
the source so APT only accepts the selected package from that host.
After `apt update`, confirm the channel appears in `apt-cache madison`. On
startup Paradev lets APT manage updates if any enabled source lists the
binary package for that channel. This includes local mirrors, older snapshots
and versions blocked by an APT pin. If a release is missing, check the source
and version in `apt-cache madison` and the candidate and priorities in
`apt-cache policy`. Refresh or repair the mirror before changing any pins.

If the startup query fails, Paradev pauses in-app updates and retries every
five minutes. Before installing a downloaded deb, even on quit, Paradev checks
APT again. It skips the install if a source now lists the package, either
query fails, or dpkg no longer reports the running version as installed and
unheld. Use `apt-mark showhold` to check for a package hold. After a hold
is lifted or a temporary query failure clears, check for updates again in
Paradev. You do not need to restart the app. A blocked update can install on
quit only after another check marks it ready. Standalone deb users can also
download a newer deb manually.

```bash
sudo tee "/etc/apt/preferences.d/$package.pref" >/dev/null <<PINS
Package: $package
Pin: origin "${base#https://}"
Pin-Priority: 500

Package: /.+/:any
Pin: origin "${base#https://}"
Pin-Priority: -1
PINS
sudo tee "/etc/apt/sources.list.d/$package.sources" >/dev/null <<SOURCES
Types: deb
URIs: $base/$channel/apt
Suites: $channel
Components: main
Signed-By: /etc/paradev/$package.asc
SOURCES
sudo apt update
apt-cache policy "$package"
apt-cache madison "$package"
sudo apt install "$package"
```

To return to a standalone deb on a machine you manage, quit Paradev and
disable the Paradev source. Run `sudo apt update` and confirm that
`apt-cache madison "$package"` lists no binary packages. Restart Paradev to
resume in-app updates. You can keep the installed package and its data.

### Fedora and compatible RPM distributions

```bash
sudo tee "/etc/yum.repos.d/$package.repo" >/dev/null <<REPO
[$package]
name=Paradev $channel
baseurl=$base/$channel/rpm/\$basearch
enabled=1
includepkgs=$package
gpgcheck=1
repo_gpgcheck=1
gpgkey=file:///etc/paradev/$package.asc
REPO
sudo dnf install "$package"
```

### openSUSE Tumbleweed

Use a temporary source to download only Paradev. Verify its name and signature
before installing it with dependencies from your normal repositories. Importing
the verified key grants system-wide RPM trust. Repeat the download and install
for upgrades. Regular system upgrades will not query this temporary source.

```bash
sudo rpm --import "/etc/paradev/$package.asc"
(
  set -euo pipefail
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  mkdir "$tmp/repos"
  zypper --non-interactive --reposd-dir "$tmp/repos" --cache-dir "$tmp" \
    --plus-repo "$base/$channel/rpm/$(uname -m)" download "$package"
  shopt -s globstar nullglob
  rpms=("$tmp"/**/*.rpm)
  test "${#rpms[@]}" = 1
  rpmkeys --dbpath "$tmp/keys" --import "/etc/paradev/$package.asc"
  rpmkeys --dbpath "$tmp/keys" --define "_pkgverify_level signature" --checksig "${rpms[0]}"
  test "$(rpm -qp --qf '%{NAME}' "${rpms[0]}")" = "$package"
  sudo zypper install "${rpms[0]}"
)
```

### NixOS

Set the expected version from the release announcement. For Canary use
`X.Y.Z.canary.TIMESTAMP`. With flakes enabled, use GnuPG, jq and Nix to
authenticate the archive before evaluating it and print a pinned input.

```bash
version=1.2.3
(
  set -euo pipefail
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  archive=$tmp/paradev-flake.tar.gz
  curl -fsS "$base/$channel/paradev-flake.tar.gz" -o "$archive"
  curl -fsS "$base/$channel/paradev-flake.tar.gz.sig" -o "$archive.sig"
  gpg --batch --dearmor -o "$tmp/key.gpg" "/etc/paradev/$package.asc"
  gpgv --keyring "$tmp/key.gpg" "$archive.sig" "$archive"
  tar -xzf "$archive" -C "$tmp"
  jq -e --arg name "$package" --arg version "$version" \
    '.name == $name and .version == $version' "$tmp/paradev/release.json" >/dev/null
  hash=$(sha256sum "$archive")
  nar=$(nix hash path "$tmp/paradev")
  encoded=$(jq -rn --arg hash "$nar" '$hash | @uri')
  printf 'inputs.paradev.url = "%s/%s/nix/%s-%s-%s.tar.gz?narHash=%s";\n' \
    "$base" "$channel" "$package" "$version" "${hash%% *}" "$encoded"
)
```

Paste the printed input into your flake. Add
`inputs.paradev.packages.${pkgs.system}.default` to your packages. For a
one-off run pass the printed URL including `narHash` to `nix run`. Repeat
verification for each new version before updating the input and lock entry.

### Removal

Use the manager that installed the package, for example `omarchy pkg drop paradev-bin`,
`sudo apt purge paradev`, `sudo dnf remove paradev` or `sudo zypper remove paradev`.
For Nix remove the input and package from the configuration and rebuild.

When retiring the repository, remove only your channel's source and key.
On Debian or Ubuntu, remove `/etc/apt/preferences.d/$package.pref` after
removing the source and refreshing APT.
On Omarchy first remove `~/.config/omarchy/hooks/pre-refresh-pacman.d/$package`.
On Arch remove the matching Include line before deleting `/etc/pacman.d/$package.conf`.
Remove the pacman trust entry with `sudo pacman-key --delete "$fingerprint"`
only if no other source uses the key.
