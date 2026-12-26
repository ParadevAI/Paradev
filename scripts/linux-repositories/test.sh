#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
stage=$(dirname "$(realpath "$0")")/stage.sh
scratch=$(mktemp -d)
export GNUPGHOME="$scratch/gnupg"
trap 'gpgconf --kill all; rm -rf "$scratch"' EXIT
mkdir -m 700 "$GNUPGHOME"
gpg --batch --pinentry-mode loopback --passphrase '' \
  --quick-generate-key 'Paradev Test <linux@example.invalid>' rsa2048 sign 1d
key=$(gpg --batch --with-colons --list-secret-keys | awk -F: '$1=="fpr" { print $10 }')

build_pair() {
  local name=$1 version=$2 deb_arch=$3 rpm_arch=$4
  mkdir -p "$scratch/deb/DEBIAN" "$scratch/in"
  cat > "$scratch/deb/DEBIAN/control" <<EOF
Package: $name
Version: ${version/-/\~}-3
Architecture: $deb_arch
Maintainer: Test <linux@example.invalid>
Description: Paradev repository fixture
EOF
  dpkg-deb --build "$scratch/deb" "$scratch/in/$deb_arch.deb"
  cat > "$scratch/test.spec" <<EOF
Name: $name
Version: ${version/-/.}
Release: 1
Summary: Paradev repository fixture
License: MIT
%description
Paradev repository fixture
%install
mkdir -p %{buildroot}/opt/paradev
touch %{buildroot}/opt/paradev/test
%files
/opt/paradev/test
EOF
  OMP_NUM_THREADS=1 rpmbuild --quiet --target "$rpm_arch" \
    --define "_topdir $scratch/build" -bb "$scratch/test.spec"
  mv "$scratch/build/RPMS/$rpm_arch/"*.rpm "$scratch/in/$rpm_arch.rpm"
}

expect_failure() {
  if bash "$stage" "$1" "$scratch/in" "$scratch/reject" "$key" "${@:3}" > "$scratch/log" 2>&1; then
    echo "Staging unexpectedly succeeded" >&2
    exit 1
  fi
  grep -F "$2" "$scratch/log"
  test ! -e "$scratch/reject/$1"
}

build_pair paradev 1.2.3 amd64 x86_64
expect_failure canary "Expected paradev-canary"
expect_failure stable "Expected release 1.2.4, found 1.2.3" 1.2.4
build_pair paradev 1.2.4 arm64 aarch64
expect_failure stable "Mixed package versions"
rm "$scratch/in/arm64.deb" "$scratch/in/aarch64.rpm"
build_pair paradev 1.2.3 arm64 aarch64
bash "$stage" stable "$scratch/in" "$scratch/out" "$key"
grep -Fxq 'Architectures: amd64 arm64' "$scratch/out/stable/apt/dists/stable/Release"
test -s "$scratch/out/stable/rpm/aarch64/repodata/repomd.xml.asc"

(
  mkdir -p "$scratch/apt"
  cd "$scratch/apt"
  mkdir -p etc/{apt.conf.d,sources.list.d,preferences.d} state/lists/partial cache/archives/partial log
  export APT_CONFIG=$PWD/apt.conf
  cat > "$APT_CONFIG" <<EOF
Dir::Etc "$PWD/etc";
Dir::State "$PWD/state";
Dir::State::status "$PWD/state/status";
Dir::Cache "$PWD/cache";
Dir::Log "$PWD/log";
APT::Architecture "amd64";
EOF
  touch etc/sources.list
  echo "deb [signed-by=$scratch/out/stable/paradev.asc] file:$scratch/out/stable/apt stable main" > etc/sources.list.d/custom.list
  cat > state/status <<EOF
Package: paradev
Version: 1.2.2
Architecture: amd64
Status: install ok installed
Description: Earlier Paradev release
EOF
  apt-get update
  apt-cache madison paradev | grep -E 'paradev +\| .*amd64 Packages$'
  apt-get --simulate upgrade | grep -F 'Inst paradev [1.2.2] (1.2.3-3 '
  apt-get download paradev
  cmp paradev_1.2.3-3_amd64.deb "$scratch/in/amd64.deb"
  sed -i 's/^/#/' etc/sources.list.d/custom.list
  test -z "$(apt-cache madison paradev)"
)

rm "$scratch/in/"*
build_pair paradev-canary 1.2.3-canary.20261118092132 amd64 x86_64
bash "$stage" canary "$scratch/in" "$scratch/out" "$key" 1.2.3-canary.20261118092132
rm "$scratch/in/x86_64.rpm"
expect_failure canary "Expected one deb and one RPM"

cd "$scratch/out/canary/apt"
index=dists/canary/main/binary-amd64
digest=$(sha256sum "$index/Packages.gz")
cmp "$index/Packages.gz" "$index/by-hash/SHA256/${digest%% *}"
grep -Fxq 'Version: 1.2.3~canary.20261118092132-3' "$index/Packages"
cmp "$scratch/in/amd64.deb" "$(awk '/^Filename:/ { print $2 }' "$index/Packages")"
