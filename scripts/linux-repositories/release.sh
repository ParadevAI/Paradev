#!/usr/bin/env bash
set -euo pipefail

# Resolve a rolling tag once. Refuse to sign a newer replacement or a stale rerun.
tag=$1
out=$2
case $tag in
  desktop-canary) channel=canary; publication=prerelease ;;
  desktop-v*)
    [[ $tag =~ ^desktop-v[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
    channel=stable; publication=latest
    ;;
  *) exit 1 ;;
esac

gh api "repos/{owner}/{repo}/releases/tags/$tag" > "$out"
id=$(jq -er 'select(.draft == false) | .id' "$out")
if [[ -n ${EXPECTED_RELEASE_ID:-} && $id != "$EXPECTED_RELEASE_ID" ]]; then
  echo "The release was replaced before publication" >&2
  exit 1
fi
if [[ $channel == canary && ${APPLY:-false} == true && -z ${EXPECTED_RELEASE_ID:-} ]]; then
  echo "Publish Canary from the Release Desktop Canary workflow on main" >&2
  exit 1
fi
if [[ $publication == latest ]]; then
  [[ $(gh api 'repos/{owner}/{repo}/releases/latest' --jq .id) == "$id" ]] || {
    echo "Refusing to publish a superseded Stable release" >&2
    exit 1
  }
  version=${tag#desktop-v}
  name=paradev
else
  version=$(jq -er 'select(.prerelease) | .assets[].name | capture("^paradev-canary-(?<v>[0-9]+\\.[0-9]+\\.[0-9]+-canary\\.[0-9]+)-amd64\\.deb$").v' "$out")
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+-canary\.[0-9]+$ ]] || exit 1
  name=paradev-canary
fi
native=${version/-canary./.canary.}
for asset in "$name-$version-"{amd64,arm64}.deb "$name-$native-1."{x86_64,aarch64}.rpm \
             "$name-bin-$native-1-"{x86_64,aarch64}.pkg.tar.zst; do
  if ! jq -er --arg name "$asset" '.assets[] | select(.name == $name) |
    (.digest // "") | select(test("^sha256:[0-9a-f]{64}$")) | sub("^sha256:";"") + "  " + $name' "$out"; then
    echo "Missing release asset or SHA-256 digest for $asset" >&2
    exit 1
  fi
done > "$out.sha256"
echo "channel=$channel"
echo "release_id=$id"
echo "version=$version"
