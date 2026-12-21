#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
: "${LINUX_PACKAGE_BUCKET:?}" "${LINUX_PACKAGE_URL:?}" "${AWS_ENDPOINT_URL_S3:?}"
: "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
: "${TAG:?}" "${EXPECTED_RELEASE_ID:?}"
scripts=$(dirname "$(realpath "$0")")
[[ $AWS_ENDPOINT_URL_S3 == https://* && $LINUX_PACKAGE_URL =~ ^https://[A-Za-z0-9.-]+/?$ ]]
channel=$1
src=$(realpath -e "$2/$channel")
version=$3
case $channel in
  stable) name=paradev; [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] ;;
  canary) name=paradev-canary; [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+-canary\.[0-9]+$ ]] ;;
  *) exit 1 ;;
esac
root=${LINUX_PACKAGE_URL%/}/$channel
bucket=$LINUX_PACKAGE_BUCKET
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
test "$(wc -l < "$4")" = 6
digest=$(sort -k2 "$4" | sha256sum | cut -d' ' -f1)
cd "$src"
key=$(sha256sum paradev.asc | cut -d' ' -f1)
gpg --batch --dearmor -o "$work/key.gpg" paradev.asc
flakes=(nix/*.tar.gz)
(( ${#flakes[@]} == 1 ))
flake=${flakes[0]}
hash=$(sha256sum "$flake")
[[ $flake == "nix/$name-${version/-canary./.canary.}-${hash%% *}.tar.gz" ]]
gpgv --keyring "$work/key.gpg" "$flake.sig" "$flake"
for arch in x86_64 aarch64; do
  for file in "arch/$arch/$name."{db,files}; do
    gpgv --keyring "$work/key.gpg" "$file.sig" "$file"
  done
  file=rpm/$arch/repodata/repomd.xml
  gpgv --keyring "$work/key.gpg" "$file.asc" "$file"
done
gpgv --keyring "$work/key.gpg" "apt/dists/$channel/InRelease"

put() {
  aws s3api put-object --bucket "$bucket" --key "$channel/$1" --body "$2" \
    --query ETag --output text "${@:3}"
}
put_once() {
  if ! put "$1" "$2" --if-none-match '*' >/dev/null 2>"$work/error"; then
    grep -q PreconditionFailed "$work/error" || { cat "$work/error" >&2; exit 1; }
  fi
}
get() {
  aws s3api get-object --bucket "$bucket" --key "$channel/$1" --query ETag --output text "$2"
}

verify_release() {
  bash "$scripts/release.sh" "$TAG" "$work/latest.json" >/dev/null || return 1
  [[ $(sort -k2 "$work/latest.json.sha256" | sha256sum | cut -d' ' -f1) == "$digest" ]]
}

verify_public() {
  local expected path actual
  local -a headers=()
  if [[ -n ${2:-} ]]; then headers=(-H "X-Paradev-Candidate: $2"); fi
  jq -r '.indexes | to_entries[] | "\(.value)  \(.key)"' "$1" > "$work/hashes" || return 1
  while read -r expected path; do
    curl -fsS --retry 3 "$root/$path" -o "$work/public" "${headers[@]}" || return 1
    echo "$expected  $work/public" | sha256sum --check --status || return 1
  done < "$work/hashes"
  jq -r '.files | to_entries[] | "\(.value)  \(.key)"' "$1" > "$work/etags" || return 1
  while read -r expected path; do
    actual=$(curl -fsSI --retry 3 "$root/$path" -o /dev/null -w '%header{etag}' "${headers[@]}") || return 1
    [[ $actual == "$expected" ]] || return 1
  done < "$work/etags"
}

# Every mutable path is selected by one conditional write. A stopped upload
# leaves the last complete generation active, including both detached signatures.
previous=$work/previous.json
if etag=$(get current.json "$work/current.json" 2>"$work/error"); then
  jq 'del(.candidate)' "$work/current.json" > "$previous"
  condition=(--if-match "$etag")
elif grep -q NoSuchKey "$work/error"; then
  condition=(--if-none-match '*')
  echo '{"disabled":true}' > "$previous"
else
  cat "$work/error" >&2
  exit 1
fi
if ! jq -e '.disabled == true' "$previous" > /dev/null; then
  prior=$(jq -er .version "$previous")
  [[ $(jq -er .key "$previous") == "$key" ]] || { echo "Signing key changed" >&2; exit 1; }
  [[ $(jq -er .root "$previous") == "$root" ]] || { echo "Public URL changed" >&2; exit 1; }
  if [[ $version == "$prior" ]]; then
    [[ $(jq -er .digest "$previous") == "$digest" ]] || { echo "Changed packages require a new version" >&2; exit 1; }
    verify_public "$previous"
    verify_release
    if [[ -f aur/PKGBUILD ]]; then
      for file in aur/{PKGBUILD,.SRCINFO}; do
        if [[ $(jq -er --arg path "$file" '.indexes[$path]' "$previous") != "$(sha256sum < "$file" | cut -d' ' -f1)" ]]; then
          echo "Active AUR recipe differs. Re-run the original publisher job or use a higher version." >&2
          exit 1
        fi
      done
    fi
    exit 0
  fi
  printf '%s\n' "$prior" "$version" | sort -VC || { echo "Refusing a downgrade" >&2; exit 1; }
  # Only the active snapshot can grant a file permanent public access.
  jq -r '.files | keys[]' "$previous" > "$work/published"
  printf '%s\n' "$prior" > "$work/version"
  while read -r path; do
    put_once "published/$path" "$work/version"
  done < "$work/published"
fi

generation=$(cat /proc/sys/kernel/random/uuid)
find . -type f -printf '%P\n' | sort > "$work/list"
while read -r path; do
  [[ $path =~ ^[a-zA-Z0-9._~+/-]+$ ]]
  case $path in
    rpm/*/repodata/repomd.xml|rpm/*/repodata/repomd.xml.asc) archive=false ;;
    apt/pool/*|*/by-hash/*|rpm/*/Packages/*|rpm/*/repodata/*|arch/*/*.zst|arch/*/*.zst.sig|nix/*) archive=true ;;
    *) archive=false ;;
  esac
  if $archive; then
    object=files/$path
  else
    object=snapshots/$generation/$path
    sha256sum "$path" >> "$work/indexes"
  fi
  put_once "$object" "$path"
  etag=$(get "$object" "$work/readback")
  if $archive; then printf '%s  %s\n' "$etag" "$path" >> "$work/files"; fi
  if [[ $archive == true && $path == *.sig ]]; then
    # A retry may have signed identical bytes at a different time.
    gpgv --keyring "$work/key.gpg" "$work/readback" "${path%.sig}"
  else
    cmp "$path" "$work/readback"
  fi
done < "$work/list"

jq -n --arg generation "$generation" --arg version "$version" --arg key "$key" \
  --arg digest "$digest" --arg flake "$flake" \
  --arg root "$root" --rawfile files "$work/files" --rawfile indexes "$work/indexes" \
  'def entries: split("\n") | map(select(length > 0) | split("  ") | {(.[1]):.[0]}) | add;
   {generation:$generation,version:$version,key:$key,digest:$digest,flake:$flake,
    root:$root,files:($files | entries),indexes:($indexes | entries)}' > "$work/next.json"
put "snapshots/$generation/previous.json" "$previous" --if-none-match '*' >/dev/null
jq --slurpfile next "$work/next.json" '.candidate = $next[0]' "$previous" > "$work/check.json"
staged=$(put current.json "$work/check.json" "${condition[@]}")
if ! verify_public "$work/next.json" "$generation" || ! verify_release; then
  echo "Repository candidate failed verification" >&2
  put current.json "$previous" --if-match "$staged" >/dev/null
  exit 1
fi
put current.json "$work/next.json" --if-match "$staged" >/dev/null
if ! verify_release; then
  echo "Channel activated, but the release could not be reconfirmed. Check GitHub before retrying." >&2
  exit 1
fi
