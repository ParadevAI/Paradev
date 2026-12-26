#!/usr/bin/env bash
set -euo pipefail

scripts=$(dirname "$(realpath "$0")")
work=$(mktemp -d)
export GNUPGHOME=$work/gnupg STORE=$work/store
trap 'gpgconf --kill all; rm -rf "$work"' EXIT
export LINUX_PACKAGE_BUCKET=test LINUX_PACKAGE_URL=https://packages.invalid AWS_ENDPOINT_URL_S3=https://storage.invalid
export AWS_ACCESS_KEY_ID=unused AWS_SECRET_ACCESS_KEY=unused
export EXPECTED_RELEASE_ID=1 EXPECTED_COMMIT=abc METADATA=$work/metadata.json
mkdir -m700 "$GNUPGHOME"
cd "$work"
gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key 'Paradev upload fixture' rsa2048 sign 1d
repo=site/stable
mkdir -p "$repo"/{nix,arch/{x86_64,aarch64},rpm/{x86_64,aarch64}/repodata,apt/dists/stable}
gpg --batch --armor --export > "$repo/paradev.asc"
printf 'apt' | gpg --batch --clearsign > "$repo/apt/dists/stable/InRelease"

gh() {
  case "$1 $2" in
    'api '*/commits/*) echo "${TAG_COMMIT:-abc}" ;;
    'api '*/latest)
      if [[ -n ${SUPERSEDE_AFTER_SWITCH:-} && $(jq -r .version "$STORE/stable/current.json") == "${TAG#desktop-v}" ]]; then
        echo 2
      else
        echo "${LATEST_ID:-1}"
      fi ;;
    'api '*/releases/tags/*) cat "$METADATA" ;;
    *) return 1 ;;
  esac
}
aws() {
  local method=$2 path=$STORE/$6 etag=''
  if [[ -f $path ]]; then etag=$(sha256sum < "$path" | cut -d' ' -f1); fi
  case $method in
    get-object)
      if [[ -z $etag ]]; then echo NoSuchKey >&2; return 1; fi
      cp "$path" "${!#}" ;;
    put-object)
      if [[ $path == *"${STOP_AT:-never}" || ${8##*/} == "${STOP_AT:-never}" ]]; then
        echo 'simulated interruption' >&2; return 1
      fi
      if [[ ${13} == --if-none-match && -n $etag ]] || [[ ${13} == --if-match && $etag != "${14}" ]]; then
        echo PreconditionFailed >&2; return 1
      fi
      install -Dm644 "$8" "$path"
      etag=$(sha256sum < "$path" | cut -d' ' -f1) ;;
    *) return 1 ;;
  esac
  echo "$etag"
}
curl() {
  local dir path=${4#"$LINUX_PACKAGE_URL/stable/"} pointer=$STORE/stable/current.json
  [[ -z ${OFFLINE:-} ]] || return 1
  if [[ ${!#} == "X-Paradev-Candidate: "* ]]; then
    dir=$(jq -er .candidate.generation "$pointer") || return 1
    [[ ${!#} == "X-Paradev-Candidate: $dir" ]] || return 1
  else
    dir=$(jq -er .generation "$pointer") || return 1
  fi
  if [[ $1 == -fsSI ]]; then
    sha256sum < "$STORE/stable/snapshots/$dir/$path" | cut -d' ' -f1
    return
  fi
  cp "$STORE/stable/snapshots/$dir/$path" "$6"
}
export -f gh aws curl

fixture() {
  local version=$1 file hash
  mkdir -p "$repo/aur"
  mkdir -p "$repo/apt/pool"
  rm -f "$repo"/apt/pool/*.deb
  echo "${2:-$version}" > "$repo/apt/pool/paradev_$version.deb"
  echo "pkgver=$version" > "$repo/aur/PKGBUILD"
  echo "pkgver = $version" > "$repo/aur/.SRCINFO"
  rm -f "$repo"/nix/*.tar.gz{,.sig}
  echo "${2:-$version}" > flake.tar.gz
  hash=$(sha256sum flake.tar.gz)
  file=$repo/nix/paradev-$version-${hash%% *}.tar.gz
  mv flake.tar.gz "$file"
  gpg --batch --detach-sign "$file"
  for file in "$repo"/arch/{x86_64,aarch64}/paradev.{db,files} "$repo"/rpm/{x86_64,aarch64}/repodata/repomd.xml; do
    echo "$version" > "$file"
    if [[ $file == *.xml ]]; then
      gpg --batch --yes --armor --detach-sign "$file"
    else
      gpg --batch --yes --detach-sign "$file"
    fi
  done
  export TAG=desktop-v$version
  for file in "paradev-$version-"{amd64,arm64}.deb "paradev-$version-1."{x86_64,aarch64}.rpm \
              "paradev-bin-$version-1-"{x86_64,aarch64}.pkg.tar.zst; do
    printf '%s  %s\n' "$(printf %s "$file" | sha256sum | cut -d' ' -f1)" "$file"
  done > packages.sha256
  jq -Rs '{id:1, draft:false, assets:[split("\n")[] | select(length>0) | split("  ") | select(.[1] | endswith(".zst") | not) |
    {name:.[1], digest:("sha256:"+.[0])}]}' packages.sha256 > "$METADATA"
}
publish() { bash "$scripts/upload.sh" stable site "$1" packages.sha256; }
reject() {
  if publish "$1" > log 2>&1; then echo 'Unexpected publication' >&2; exit 1; fi
  cmp first "$STORE/stable/current.json"
}

fixture 1.0.0
if OFFLINE=1 publish 1.0.0 > log 2>&1; then exit 1; fi
jq -e '.disabled == true' "$STORE/stable/current.json"
publish 1.0.0
cp "$STORE/stable/current.json" first
publish 1.0.0
echo changed >> "$repo/aur/PKGBUILD"
reject 1.0.0
grep -q 'Re-run the original publisher job' log
fixture 1.0.0
sed -i '1s/$/changed/' packages.sha256
reject 1.0.0
grep -q 'new version' log
fixture 1.0.1
STOP_AT=paradev.files reject 1.0.1
grep -q 'simulated interruption' log
OFFLINE=1 reject 1.0.1
grep -q 'failed verification' log
TAG_COMMIT=moved reject 1.0.1
grep -q 'no longer points to the verified commit' log
LATEST_ID=2 reject 1.0.1
grep -q 'superseded' log
if STOP_AT=next.json publish 1.0.1 > log 2>&1; then exit 1; fi
grep -q 'simulated interruption' log
jq -e '.version == "1.0.0" and .candidate.version == "1.0.1"' "$STORE/stable/current.json"
abandoned=$(jq -er .candidate.flake "$STORE/stable/current.json")
abandoned_generation=$(jq -er .candidate.generation "$STORE/stable/current.json")
fixture 1.0.1 revised
publish 1.0.1
jq -e '.version == "1.0.1" and .candidate == null' "$STORE/stable/current.json"
generation=$(jq -er .generation "$STORE/stable/current.json")
cmp first "$STORE/stable/snapshots/$generation/previous.json"
original=$(jq -er .generation first)
grep -Fxq 1.0.0 "$STORE/stable/snapshots/$original/$(jq -er .flake first)"
grep -Fxq "$original" "$STORE/stable/published/$(jq -er .flake first)"
grep -Fxq revised "$STORE/stable/snapshots/$generation/$(jq -er .flake "$STORE/stable/current.json")"
deb=apt/pool/paradev_1.0.1.deb
grep -Fxq 1.0.1 "$STORE/stable/snapshots/$abandoned_generation/$deb"
grep -Fxq revised "$STORE/stable/snapshots/$generation/$deb"
fixture 1.0.2
if SUPERSEDE_AFTER_SWITCH=1 publish 1.0.2 > log 2>&1; then exit 1; fi
grep -q 'Channel activated' log
jq -e '.version == "1.0.2"' "$STORE/stable/current.json"
test ! -e "$STORE/stable/published/$abandoned"
grep -Fxq "$generation" "$STORE/stable/published/$deb"
