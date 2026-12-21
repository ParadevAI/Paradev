#!/usr/bin/env bash
set -euo pipefail

scripts=$(dirname "$(realpath "$0")")
work=$(mktemp -d)
export GNUPGHOME=$work/gnupg STORE=$work/store
trap 'gpgconf --kill all; rm -rf "$work"' EXIT
export LINUX_PACKAGE_BUCKET=test LINUX_PACKAGE_URL=https://packages.invalid AWS_ENDPOINT_URL_S3=https://storage.invalid
export AWS_ACCESS_KEY_ID=unused AWS_SECRET_ACCESS_KEY=unused
mkdir -m700 "$GNUPGHOME"
cd "$work"
gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key 'Paradev upload fixture' rsa2048 sign 1d
repo=site/stable
mkdir -p "$repo"/{nix,arch/{x86_64,aarch64},rpm/{x86_64,aarch64}/repodata,apt/dists/stable}
gpg --batch --armor --export > "$repo/paradev.asc"
printf 'apt' | gpg --batch --clearsign > "$repo/apt/dists/stable/InRelease"

aws() {
  local method=$2 path=$STORE/$6 etag=''
  if [[ -f $path ]]; then etag=$(sha256sum < "$path" | cut -d' ' -f1); fi
  case $method in
    get-object)
      if [[ -z $etag ]]; then echo NoSuchKey >&2; return 1; fi
      cp "$path" "${!#}" ;;
    put-object)
      if [[ $path == *"${STOP_AT:-never}" ]]; then echo 'simulated interruption' >&2; return 1; fi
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
  local dir path=${4#"$LINUX_PACKAGE_URL/stable/"}
  [[ -z ${OFFLINE:-} ]] || return 1
  if [[ $1 == -fsSI ]]; then
    sha256sum < "$STORE/stable/files/$path" | cut -d' ' -f1
    return
  fi
  dir=$(jq -er .generation "$STORE/stable/current.json")
  cp "$STORE/stable/snapshots/$dir/$path" "$6"
}
export -f aws curl

fixture() {
  local version=$1 file
  for file in "$repo"/arch/{x86_64,aarch64}/paradev.{db,files} "$repo"/rpm/{x86_64,aarch64}/repodata/repomd.xml "$repo/nix/paradev-$version.tar.gz"; do
    echo "$version" > "$file"
    if [[ $file == *.xml ]]; then
      gpg --batch --yes --armor --detach-sign "$file"
    else
      gpg --batch --yes --detach-sign "$file"
    fi
  done
  seq 6 | sed "s/^/$version-/" > packages.sha256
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
sed -i '1s/$/changed/' packages.sha256
reject 1.0.0
grep -q 'new version' log
fixture 1.0.1
STOP_AT=paradev.files reject 1.0.1
grep -q 'simulated interruption' log
OFFLINE=1 reject 1.0.1
grep -q 'failed verification' log
publish 1.0.1
jq -e '.version == "1.0.1"' "$STORE/stable/current.json"
grep -Fxq 1.0.0 "$STORE/stable/files/nix/paradev-1.0.0.tar.gz"
