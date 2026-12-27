#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
shopt -s nullglob

fail() {
  echo "$*" >&2
  exit 1
}

[[ $# == 4 || $# == 5 ]] || fail "Usage: $0 stable|canary ARTIFACTS OUTPUT SIGNING_KEY_FINGERPRINT [RELEASE_VERSION]"
channel=$1
artifacts=$(realpath -e "$2")
output=$(realpath -m "$3")
key=$4
case $channel in
  stable) package=paradev ;;
  canary) package=paradev-canary ;;
  *) fail "Invalid channel $channel" ;;
esac
[[ $key =~ ^[0-9a-fA-F]{40}$ ]] || fail "Expected a full signing key fingerprint"
[[ -d $artifacts ]] || fail "Missing artifact directory"
[[ ! -e $output/$channel ]] || fail "Repository already exists in $output/$channel"

mkdir -p "$output"
scratch=$(mktemp -d "$output/.stage.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
repo=$scratch/$channel
mkdir -p "$repo"

version=
for input in "$artifacts"/*.deb "$artifacts"/*.rpm; do
  [[ -f $input && ! -L $input ]] || fail "Expected a regular file at $input"
  case $input in
    *.deb)
      info=$(dpkg-deb --show --showformat="\${Package} \${Version} \${Architecture}" "$input")
      read -r name raw arch <<< "$info"
      [[ $arch == amd64 || $arch == arm64 ]] || fail "Unexpected deb architecture $arch"
      destination="$repo/apt/pool/main/$arch/${name}_${raw}_$arch.deb"
      ;;
    *.rpm)
      info=$(rpm -qp --qf '%{NAME} %{VERSION} %{RELEASE} %{ARCH}' "$input")
      read -r name raw release arch <<< "$info"
      [[ $arch == x86_64 || $arch == aarch64 ]] || fail "Unexpected RPM architecture $arch"
      [[ $release =~ ^[0-9]+$ ]] || fail "Unexpected RPM release $release"
      destination="$repo/rpm/$arch/Packages/$name-$raw-$release.$arch.rpm"
      ;;
  esac
  [[ $name == "$package" ]] || fail "Expected $package, found $name"
  [[ $raw =~ ^([0-9]+\.[0-9]+\.[0-9]+)([.~-]canary\.([0-9]+))?(-[0-9]+)?$ ]] || fail "Invalid version $raw"
  normalized=${BASH_REMATCH[1]}
  timestamp=${BASH_REMATCH[3]}
  if [[ $channel == canary ]]; then
    [[ -n $timestamp ]] || fail "Missing Canary timestamp in $raw"
    normalized+="-canary.$timestamp"
  else
    [[ -z $timestamp ]] || fail "Unexpected Canary timestamp in $raw"
  fi
  if [[ $# == 5 && $normalized != "${5:-}" ]]; then
    fail "Expected release $5, found $normalized"
  fi
  [[ ${version:=$normalized} == "$normalized" ]] || fail "Mixed package versions $version and $normalized"
  mkdir -p "$(dirname "$destination")"
  [[ ! -e $destination ]] || fail "Duplicate package $destination"
  install -m644 "$input" "$destination"
done
[[ -n $version ]] || fail "No packages found in $artifacts"

architectures=()
for pair in amd64:x86_64 arm64:aarch64; do
  deb_arch=${pair%:*}
  rpm_arch=${pair#*:}
  debs=("$repo/apt/pool/main/$deb_arch"/*.deb)
  rpms=("$repo/rpm/$rpm_arch/Packages"/*.rpm)
  if (( ${#debs[@]} + ${#rpms[@]} )); then
    (( ${#debs[@]} == 1 && ${#rpms[@]} == 1 )) || fail "Expected one deb and one RPM for $pair"
    architectures+=("$deb_arch")
  fi
done

gpg --batch --armor --export "$key" > "$repo/paradev.asc"
gpg --batch --dearmor -o "$scratch/keyring.gpg" "$repo/paradev.asc"
sign() {
  gpg --batch --local-user "$key" --armor --detach-sign -o "$2" "$1"
  gpgv --keyring "$scratch/keyring.gpg" "$2" "$1"
}

(
  cd "$repo/apt"
  dist=dists/$channel
  for arch in "${architectures[@]}"; do
    index=$dist/main/binary-$arch
    mkdir -p "$index"
    apt-ftparchive packages "pool/main/$arch" > "$index/Packages"
    grep -Fxq "Package: $package" "$index/Packages"
    gzip -n -c "$index/Packages" > "$index/Packages.gz"
  done
  apt-ftparchive \
    -o "APT::FTPArchive::Release::Origin=Paradev" \
    -o "APT::FTPArchive::Release::Label=Paradev" \
    -o "APT::FTPArchive::Release::Suite=$channel" \
    -o "APT::FTPArchive::Release::Codename=$channel" \
    -o "APT::FTPArchive::Release::Architectures=${architectures[*]}" \
    -o "APT::FTPArchive::Release::Components=main" \
    -o "APT::FTPArchive::Release::Acquire-By-Hash=yes" \
    release "$dist" > "$scratch/Release"
  mv "$scratch/Release" "$dist/Release"
  cd "$dist"
  for index in main/binary-*/Packages{,.gz}; do
    for algorithm in sha256 sha512; do
      digest=$("${algorithm}sum" "$index")
      install -Dm644 "$index" "${index%/*}/by-hash/${algorithm^^}/${digest%% *}"
    done
  done
  sign Release Release.gpg
  gpg --batch --local-user "$key" --clearsign -o InRelease Release
  gpgv --keyring "$scratch/keyring.gpg" InRelease
)

rpmkeys --dbpath "$scratch/rpmdb" --import "$repo/paradev.asc"
for base in "$repo"/rpm/*; do
  for rpm in "$base"/Packages/*.rpm; do
    rpmsign --define "__gpg /usr/bin/gpg" --define "_gpg_name $key" \
      --define "_gpg_digest_algo sha256" --addsign "$rpm"
    rpmkeys --dbpath "$scratch/rpmdb" --define "_pkgverify_level signature" --checksig "$rpm"
    # Re-signing changes the bytes even for a retry of the same release. Old indexes must still work.
    digest=$(sha256sum "$rpm")
    mv "$rpm" "$base/Packages/${digest%% *}-${rpm##*/}"
  done
  createrepo_c "$base"
  sign "$base/repodata/repomd.xml" "$base/repodata/repomd.xml.asc"
done

mv -T "$repo" "$output/$channel"
echo "Staged $package $version at $output/$channel"
