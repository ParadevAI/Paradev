# Linux desktop releases

Desktop builds produce AppImage, deb, RPM and Arch packages on native x64 and
ARM64 runners. Both builds use the Ubuntu 22.04 toolchain and check the existing
glibc 2.35 and GLIBCXX 3.4.30 minimums. Check the distribution's library
versions before using an older enterprise Linux release. Alpine and other musl
systems need a glibc environment.

Publishing a Stable GitHub release starts `publish-linux.yml`. Drafts stay
private. The Canary workflow calls it after publishing from main because the
GitHub token cannot trigger another release event. Each channel gets its own
APT suite, RPM and pacman indexes, versioned Arch packages and Nix flake. Keep historical
payloads and by-hash files available for cached indexes and pinned Nix inputs.
The rolling Canary tag alone cannot serve those files.

## Release operator

Configure the following GitHub Actions environment secrets in `production` for
Stable and `linux-canary` for Canary. Restrict `linux-canary` to the `main`
branch so temporary build branches cannot use the signing key. Keep
signing keys out of the desktop build and developer environments.

For the existing CDN set `LINUX_PACKAGE_USE_CDN=true` and leave the dedicated
bucket settings empty. Actions reads the existing `CDN_R2_BUCKET`,
`CDN_R2_ENDPOINT`, `CDN_R2_ACCESS_KEY_ID`, `CDN_R2_SECRET_ACCESS_KEY` and
`CDN_URL` secrets. All uploads go under `linux/stable/` or `linux/canary/`.
The public base URL is `$CDN_URL/linux`. The job verifies public metadata
before it updates AUR. Without either storage option the job runs in dry mode.

| Secret | Value |
| --- | --- |
| `LINUX_PACKAGE_BUCKET` | Dedicated S3-compatible bucket name. Mutually exclusive with the CDN option. |
| `LINUX_PACKAGE_URL` | Public HTTPS URL serving the bucket root, with no channel suffix |
| `LINUX_PACKAGE_ENDPOINT` | S3 API endpoint for a compatible provider. Leave empty for AWS. |
| `LINUX_PACKAGE_REGION` | AWS region or `auto` for R2 |
| `LINUX_PACKAGE_ACCESS_KEY_ID`, `LINUX_PACKAGE_SECRET_ACCESS_KEY` | Upload credentials scoped to this channel's prefix |
| `LINUX_PACKAGE_SIGNING_KEY` | ASCII-armored RSA signing key export usable by unattended GnuPG |
| `LINUX_PACKAGE_FINGERPRINT` | Full 40-digit primary key fingerprint |
| `LINUX_AUR_SSH_KEY` | Optional private key for a maintainer of the channel's AUR package |
| `LINUX_AUR_KNOWN_HOSTS` | Verified SSH known hosts entry for aur.archlinux.org, required for AUR pushes |

Use a dedicated signing subkey. Publish the fingerprint through an independent
trusted channel before onboarding users. Check AUR ownership and coordinate
with existing Superset maintainers before enabling AUR publication. The job
pushes only PKGBUILD and .SRCINFO to `paradev-bin` or `paradev-canary-bin`.
It does not change the existing community packages. With the SSH key unset,
the generated recipe remains available under the channel's `aur/` directory.

Select **test_linux** in **Release Desktop Canary** to build both architectures
as workflow artifacts without replacing the shared Canary release. To publish
Canary, run the full workflow on main. Only that run can sign its release ID.

Use **Publish Linux packages** on main to verify a published release or retry
an interrupted Stable publication. Enter the latest `desktop-vX.Y.Z` or `desktop-canary`.
Leave **apply** unchecked for a disposable key and no network writes. A dry run
still downloads the release, checks GitHub asset digests, exercises installs
in clean containers and signs local indexes. Verify that the configured public
URL serves the uploaded packages before announcing the channel.

For local repository tests use Ubuntu 24.04 with apt-utils, dpkg-dev, gnupg,
rpm, createrepo-c, file, jq and libarchive-tools. Run from the repo root.

```sh
bash scripts/linux-repositories/test.sh
bash scripts/linux-repositories/test-release.sh
```

## Installation after publication

Pick one channel. The examples use Stable. For Canary set `channel=canary`
and `package=paradev-canary`. Quit any standalone AppImage before switching.
A custom launcher under `~/.local/share/applications` may still open the old
AppImage. Check its Exec line before retiring it. The system package installs
a separate launcher and leaves user data alone.

### Repository key for pacman, APT and RPM

Set `base` to the public package URL and `fingerprint` to the independently
verified uppercase fingerprint. The example URL is a placeholder. Run these
commands in Bash, then follow the section for your distribution.

```bash
channel=stable
package=paradev
base=https://packages.example.invalid
fingerprint=REPLACE_WITH_VERIFIED_FINGERPRINT
(
  set -euo pipefail
  key=$(mktemp)
  trap 'rm -f "$key"' EXIT
  curl -fsSL "$base/$channel/paradev.asc" -o "$key"
  actual=$(gpg --batch --show-keys --with-colons "$key" | awk -F: '$1=="pub"{primary=1} primary && $1=="fpr"{print $10; primary=0}')
  test "$actual" = "$fingerprint"
  sudo install -Dm644 "$key" "/etc/paradev/$package.asc"
)
```

Stop if the fingerprint check fails.

### Arch and Omarchy

The signed repository works without an AUR account or helper. Only trust a
key you verified above. Locally signing a key trusts it across pacman.
Use the same shell variables as in the key step.

```bash
sudo pacman-key --add "/etc/paradev/$package.asc"
sudo pacman-key --lsign-key "$fingerprint"
printf '[%s]\nSigLevel = Required DatabaseRequired\nServer = %s/%s/arch/$arch\n' "$package" "$base" "$channel"
```

Append the printed block once to `/etc/pacman.conf`. Keep the literal `$arch`.
On Omarchy run `omarchy update` to refresh and upgrade, then
`omarchy pkg add "$package-bin"`. Subsequent `omarchy update` runs include
Paradev. On other Arch systems install `"$package-bin"` during a full upgrade.

Alternatively, once the AUR entry is published, skip the repository and key
steps. Review the recipe and run `omarchy pkg aur add paradev-bin` or
`omarchy pkg aur add paradev-canary-bin`. This path uses the AUR stage of
`omarchy update`.

### Ubuntu, Debian and derivatives

Keep the source filename shown here. The desktop detects the matching
`.sources` or `.list` file on startup and gives APT control of updates.
Standalone deb and writable AppImage installations retain in-app updates.
Upgrade an existing Canary deb before adding Stable. Older Canary versions
share a launcher path with Stable.

```bash
sudo tee "/etc/apt/sources.list.d/$package.sources" >/dev/null <<SOURCES
Types: deb
URIs: $base/$channel/apt
Suites: $channel
Components: main
Signed-By: /etc/paradev/$package.asc
SOURCES
sudo apt update
sudo apt install "$package"
```

### Fedora and compatible RPM distributions

```bash
sudo tee "/etc/yum.repos.d/$package.repo" >/dev/null <<REPO
[$package]
name=Paradev $channel
baseurl=$base/$channel/rpm/\$basearch
enabled=1
gpgcheck=1
repo_gpgcheck=1
gpgkey=file:///etc/paradev/$package.asc
REPO
sudo dnf install "$package"
```

### openSUSE Tumbleweed

```bash
sudo rpm --import "/etc/paradev/$package.asc"
sudo zypper addrepo --refresh "$base/$channel/rpm/$(uname -m)" "$package"
sudo zypper refresh "$package"
sudo zypper install "$package"
```

### NixOS

Use the channel's flake URL as a flake input and update its lock entry to
upgrade. For a one-off run use the public URL in place of the placeholder.

```sh
nix run https://packages.example.invalid/stable/paradev-flake.tar.gz
```

### Removal

Use the same manager that installed the package. For example, run
`omarchy pkg drop paradev-bin`, `sudo apt purge paradev`,
`sudo dnf remove paradev` or `sudo zypper remove paradev`. Remove only the
source file and key created for that channel if retiring its repository.
For a Nix system remove the package from the configuration and rebuild.
