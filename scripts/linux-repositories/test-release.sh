#!/usr/bin/env bash
set -euo pipefail

scripts=$(dirname "$(realpath "$0")")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"

gh() {
  case "$1 $2" in
    'release view') echo 1 ;;
    'run download') test "$5" = linux-release-1 && cp -RT build-receipt "$7" ;;
    'api '*/actions/runs/123) cat build.json ;;
    'api '*/commits/*) echo "${TAG_COMMIT:-abc}" ;;
    'api '*/latest) echo "${LATEST_ID:-1}" ;;
    'api '*/releases/tags/*) cat metadata.json ;;
    *) return 1 ;;
  esac
}
export -f gh
export GITHUB_REPOSITORY=example/project EXPECTED_RELEASE_ID=1

for channel in stable canary; do
  if [[ $channel == stable ]]; then
    name=paradev; version=1.2.3; tag=desktop-v1.2.3; label=; event=push; branch=$tag; workflow=release-desktop
  else
    name=paradev-canary; version=1.2.3-canary.20261201023000; tag=desktop-canary; label=-Canary; event=schedule; branch=main; workflow=release-desktop-canary
  fi
  mkdir "$channel"
  cd "$channel"
  native=${version/-canary./.canary.}
  touch "$name-$version-"{amd64,arm64}.deb "$name-$native-1."{x86_64,aarch64}.rpm
  for arch in x86_64 aarch64; do
    printf '%s\n' "arch = $arch" "pkgname = $name-bin" "pkgver = $native-1" 'depend = git' > .PKGINFO
    bsdtar -cf "$name-bin-$native-1-$arch.pkg.tar.zst" .PKGINFO
  done
  sha256sum ./*.deb ./*.rpm ./*.zst | jq -R -s --arg channel "$channel" '
    {id: 1, draft: false, prerelease: ($channel == "canary"),
    assets: [split("\n")[] | select(length > 0) | split("  ./") | {name: .[1], digest: ("sha256:" + .[0])}]}' > metadata.json
  bash "$scripts/../release/linux-receipt.sh" "$tag" . build-receipt
  jq -n --arg branch "$branch" --arg event "$event" --arg name "$workflow" \
    '{head_branch:$branch, event:$event, path:(".github/workflows/"+$name+".yml"),
      head_repository:{full_name:"example/project"}, head_sha:"abc", conclusion:"success", run_attempt:1}' > build.json
  bash "$scripts/resolve.sh" 123 > outputs
  grep -Fxq "version=$version" outputs
  test "$(wc -l < release.json.sha256)" = 6
  sha256sum -c release.json.sha256
  bash "$scripts/recipes.sh" "$channel" . out https://packages.example.test
  repo=out/$channel
  grep -Fxq "pkgname=$name-bin" "$repo/aur/PKGBUILD"
  grep -Fxq "pkgver=$native" "$repo/aur/PKGBUILD"
  hash=$(sha256sum "$repo"/nix/*.tar.gz)
  tar -xOf "$repo/nix/$name-$native-${hash%% *}.tar.gz" paradev/release.json | jq -e --arg name "$name" \
    '.name == $name and (.sources | length == 2) and (.sources["aarch64-linux"].url | endswith("-aarch64.pkg.tar.zst"))'

  for arch in x86_64 arm64; do
    image=$name-$version-$arch.AppImage
    echo "$arch" > "$image"
    suffix=linux
    if [[ $arch == arm64 ]]; then suffix=linux-arm64; fi
    echo "path: $image" > "test-$suffix.yml"
  done
  bash "$scripts/../release/linux-aliases.sh" "$channel"
  cmp latest-linux.yml test-linux.yml
  cmp latest-linux-arm64.yml test-linux-arm64.yml
  cmp "Paradev$label-arm64.AppImage" "$name-$version-arm64.AppImage"
  if [[ $channel == canary ]]; then cmp canary-linux-arm64.yml latest-linux-arm64.yml; fi

  if [[ $channel == stable ]] && LATEST_ID=2 bash "$scripts/release.sh" "$tag" stale.json; then
    echo 'Accepted a superseded stable release' >&2
    exit 1
  fi
  for expected in '' 2; do
    if EXPECTED_RELEASE_ID=$expected bash "$scripts/release.sh" "$tag" replaced.json; then
      echo 'Accepted a replacement release' >&2
      exit 1
    fi
  done
  if TAG_COMMIT=other bash "$scripts/resolve.sh" 123; then
    echo 'Accepted a different commit' >&2
    exit 1
  fi
  cp metadata.json valid.json
  jq '.assets[0].digest = ("sha256:" + ("f" * 64))' valid.json > metadata.json
  if bash "$scripts/resolve.sh" 123; then
    echo 'Accepted a replaced asset on the same release' >&2
    exit 1
  fi
  cp valid.json metadata.json
  jq '.event = "pull_request"' build.json > changed && mv changed build.json
  if bash "$scripts/resolve.sh" 123; then
    echo 'Accepted an untrusted run' >&2
    exit 1
  fi
  jq 'del(.assets[0].digest)' valid.json > metadata.json
  if bash "$scripts/release.sh" "$tag" incomplete.json; then
    echo 'Accepted a missing digest' >&2
    exit 1
  fi
  jq '.draft = true' valid.json > metadata.json
  if bash "$scripts/release.sh" "$tag" draft.json; then
    echo 'Accepted an unpublished draft' >&2
    exit 1
  fi
  cd "$tmp"
done
