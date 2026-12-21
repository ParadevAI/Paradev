#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

run=$1
[[ $run =~ ^[1-9][0-9]*$ ]] || exit 1
scripts=$(dirname "$(realpath "$0")")
gh api "repos/{owner}/{repo}/actions/runs/$run" > run.json
jq -e --arg repo "${GITHUB_REPOSITORY:?}" '
  .conclusion == "success" and .head_repository.full_name == $repo and
  ((.path == ".github/workflows/release-desktop.yml" and .event == "push" and
    (.head_branch | test("^desktop-v[0-9]+\\.[0-9]+\\.[0-9]+$"))) or
   (.path == ".github/workflows/release-desktop-canary.yml" and .head_branch == "main" and
    (.event == "schedule" or .event == "workflow_dispatch")))' run.json >/dev/null
attempt=$(jq -er .run_attempt run.json)
gh run download "$run" --name "linux-release-$attempt" --dir receipt
tag=$(jq -er 'if .head_branch == "main" then "desktop-canary" else .head_branch end' run.json)
test "$tag" = "$(cat receipt/tag)"
test "$(gh api "repos/{owner}/{repo}/commits/$tag" --jq .sha)" = "$(jq -er .head_sha run.json)"
export EXPECTED_RELEASE_ID
EXPECTED_RELEASE_ID=$(cat receipt/id)
[[ $EXPECTED_RELEASE_ID =~ ^[1-9][0-9]*$ ]]
bash "$scripts/release.sh" "$tag" release.json > release.outputs
sort -k2 release.json.sha256 | cmp - receipt/packages.sha256
cat release.outputs
echo "tag=$tag"
echo "checksums=$(base64 -w0 receipt/packages.sha256)"
