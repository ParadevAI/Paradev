#!/usr/bin/env bash
set -euo pipefail
[[ -e /.dockerenv || -e /run/.containerenv ]] || exit 1
scripts=$(dirname "$(realpath "$0")")
work=$(mktemp -d)
export GNUPGHOME="$work/gnupg"
trap 'gpgconf --kill all; rm -rf "$work"' EXIT
cd "$work"
mkdir -m700 "$GNUPGHOME"
mkdir -p root/var/lib/pacman root/var/cache/pacman/pkg arch/{x86_64,aarch64} usr/share/paradev
gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key 'Paradev packaging test' rsa2048 sign 1d
cat > pacman.conf <<CONFIG
[options]
Architecture = x86_64
GPGDir = $GNUPGHOME
SigLevel = Required DatabaseRequired
[paradev]
Server = file://$work/arch/\$arch
CONFIG
for version in 1.0.0 1.0.1; do
  echo "$version" > usr/share/paradev/version
  for arch in x86_64 aarch64; do
    file="arch/$arch/paradev-bin-$version-1-$arch.pkg.tar.zst"
    printf '%s\n' 'pkgname = paradev-bin' "pkgver = $version-1" "arch = $arch" 'pkgdesc = Test' > .PKGINFO
    bsdtar --zstd -cf "$file" .PKGINFO usr
    gpg --batch --detach-sign "$file"
  done
  bash "$scripts/arch-index.sh" stable "$PWD/arch"
  for index in arch/*/*.{db,files}; do
    gpg --batch --yes --detach-sign "$index"
  done
  if [[ $version == 1.0.0 ]]; then
    pacman --config "$work/pacman.conf" --root "$work/root" --noconfirm -Sy paradev-bin
  else
    pacman --config "$work/pacman.conf" --root "$work/root" --noconfirm -Syyu
  fi
  grep -Fxq "$version" root/usr/share/paradev/version
  rm arch/*/*.zst{,.sig}
done
echo tampered >> arch/x86_64/paradev.db
if pacman --config "$work/pacman.conf" --root "$work/root" -Syy > sync.log 2>&1; then
  echo 'Accepted a modified Arch database' >&2
  exit 1
fi
grep -i 'signature' sync.log
