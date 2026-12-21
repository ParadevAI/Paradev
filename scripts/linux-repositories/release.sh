#!/usr/bin/env bash
set -euo pipefail

tag=$1
out=$2
receipt=$3
case $tag in
  desktop-canary) channel=canary; publication=prerelease ;;
  desktop-v*)
    [[ $tag =~ ^desktop-v[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
    channel=stable; publication=latest
    ;;
  *) exit 1 ;;
esac

if [[ $(gh api "repos/{owner}/{repo}/commits/$tag" --jq .sha) != "${EXPECTED_COMMIT:?}" ]]; then
  echo "The release tag no longer points to the verified commit" >&2
  exit 1
fi
gh api "repos/{owner}/{repo}/releases/tags/$tag" > "$out"
id=$(jq -er 'select(.draft == false) | .id' "$out")
if [[ $id != "${EXPECTED_RELEASE_ID:-}" ]]; then
  echo "The release ID does not match the release workflow" >&2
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
for asset in "$name-$version-"{amd64,arm64}.deb "$name-$native-1."{x86_64,aarch64}.rpm; do
  if ! jq -er --arg name "$asset" '.assets[] | select(.name == $name) |
    (.digest // "") | select(test("^sha256:[0-9a-f]{64}$")) | sub("^sha256:";"") + "  " + $name' "$out"; then
    echo "Missing release asset or SHA-256 digest for $asset" >&2
    exit 1
  fi
done > "$out.sha256"
for package in "$name-bin-$native-1-"{x86_64,aarch64}.pkg.tar.zst; do
  hash=$(awk -v file="$package" '$2 == file {print $1}' "$receipt")
  [[ $hash =~ ^[0-9a-f]{64}$ ]] || { echo "Missing Arch checksum for $package" >&2; exit 1; }
  printf '%s  %s\n' "$hash" "$package"
done >> "$out.sha256"
echo "channel=$channel"
echo "release_id=$id"
echo "version=$version"
