---
name: revyl-pr-proof
description: Attach on-device proof to a pull request - check the pull request's build on a Revyl cloud device and post the verdict, a screenshot, and the session link as a PR comment. Use when the user asks to prove, verify, or attach evidence for a PR or branch on iOS, Android, or web before review or merge.
argument-hint: the pull request or branch, and the platform
allowed-tools: mcp__revyl__*, Bash(revyl:*)
---

# Prove the pull request on a device

## 1. Find the pull request's build

Get the PR's head branch and commit (`gh pr view --json headRefName,headRefOid`)
and keep that commit as the one you test. Call
`list_builds` with the app and that branch, and use the build for the head
commit. When it is still building, follow it with `get_build` until it is
ready. If there is no build for the head commit, say so and ask before calling
`start_build`, which uses the organization's build minutes and builds only
what is pushed.

Without the Revyl MCP tools, list builds on every Revyl branch with
`revyl build list --app <app> --all-branches --json` (more with `--page` while
`has_next`), take the version whose metadata records `headRefOid` as its
commit, and follow `revyl-cli` with its `id` as `--build-version-id`.

## 2. Check it

Follow `revyl-device-check` from its confirmation step on that exact
`build_id`: one session, shown in a Paradev pane, only the behavior the PR
changes, a screenshot you have looked at, and `stop_device_session` even when
a check fails.

## 3. Post the proof

Read `headRefOid` again first. If the head moved, say the proof is for the
older commit and post no pass for the new head. Comment on the PR with
`gh pr comment`: one line with the verdict and the tested commit, the steps
you checked, the screenshot, and the session's report or recording link from
`get_session_recording`. State a failure plainly with the step that failed.
Never paste a sign-in link, token, or the viewer URL of a session still
running.
