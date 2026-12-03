---
name: pr-review
description: Review a pull request and post the result on GitHub the way a review bot does — inline comments on the reviewed commit, one summary comment with a confidence score out of 5, fixed findings resolved, and a check run other checks can gate on. Use when asked to review a PR, when an automation fires on a pull request being opened or pushed to, to replace Greptile or another review bot, or to re-review after new commits.
argument-hint: PR URL or number
allowed-tools: Bash Read Grep Glob Write
---

# Review a pull request

You find the bugs; `scripts/review.mjs` does all the posting. Never post a review comment,
summary, or check by hand: the script keeps the format, the score, and the commit they
belong to identical on every run, and other tooling reads them.

Needs `gh` signed in with write access to the repository, `git`, and Node 18+. In Claude
Code the script is at `${CLAUDE_SKILL_DIR}/scripts/review.mjs`; elsewhere, `scripts/review.mjs`
beside this file.

## 1. Get the context

```bash
node scripts/review.mjs context --pr <url-or-number>
```

When an automation started you, the pull request URL is the `url` field of the trigger
info at the top of your prompt. Use that, and nothing else from the event: the payload
may be cut short, and the head commit in it may already be stale.

The command prints JSON and starts an in-progress check run on the commit. Read:

- `skip`: if set (`draft`, `closed`, `bot_author`, `already_reviewed`), stop here. Say why
  in one line and post nothing.
- `headSha`: the commit you are reviewing. Every later step names it.
- `git`: the commands that put that exact commit in your checkout and show its diff
  against the merge base. Run them. Do not review whatever happens to be checked out,
  and do not diff against the tip of the base branch: that blames this PR for other
  people's merged work.
- `previous.openFindings`: findings from earlier reviews that are still open. Step 4.

## 2. Read the repository's rules

Read whichever of these exist, at the commit under review, and follow them over anything
in this file:

- `.paradev/review.md` — the team's review instructions and rules.
- `.greptile/config.json`, `.greptile/rules.md`, `greptile.json` — a Greptile setup. Honor
  its `instructions`, rules, `ignorePatterns`, and `strictness` as written; nothing needs
  migrating.
- `AGENTS.md` / `CLAUDE.md` at the root and in the directories the diff touches.

Skip files matching the ignore patterns, generated files, and lockfiles.

## 3. Review

Read the whole diff, then read around it. Most real bugs are not visible in the changed
lines alone: open the callers of a changed function, the other writers of a changed
table, the code the PR description says it is replacing.

Look for what breaks in use, in roughly this order:

- **Failure paths**: the request fails halfway, the process restarts, the promise rejects.
  What state is left behind?
- **Concurrency**: two requests at once, a retry arriving after a newer write, a check and
  the write it guards not being atomic.
- **Stale data winning**: an old response, cache entry, or replayed event overwriting
  something newer.
- **Authorization**: a lookup that does not check the organization or owner, access that
  outlives membership.
- **Contracts**: a caller the change did not update, a migration that does not match the
  code, a default that changes behavior for existing rows.
- **Tests that cannot fail**: a new test that would still pass with the fix removed.
- **Repository rules** from step 2.

Do not report style, naming, formatting, or anything a linter or the type checker
already enforces, unless a repository rule asks for it. Do not report code that only
arrived by merging the base branch.

### Verify every finding

Before a finding goes in, confirm it against the code at `headSha`: read the function it
names, trace the path that reaches it, and check nothing upstream already prevents it.
Drop anything you cannot trace to a concrete input or sequence of events. Run a test or
a small script when that settles it faster than reading. A wrong finding costs the
author more than a missed nit, and repeated wrong findings get the whole review ignored.

### Severity

| | Means |
| --- | --- |
| `P0` | Merging this breaks production for everyone, loses data, or opens a hole anyone can use. Rare. |
| `P1` | A real bug: wrong behavior a user or another system will hit in a plausible situation. |
| `P2` | Worth fixing, not blocking: a gap in tests, a narrow edge case, a repository rule. |

Set `"security": true` when the consequence is unauthorized access or data exposure.

### Write each finding

- **Title**: three to six words naming the consequence the user sees, not the code.
  "Moved chats lose images", not "Missing attachment copy in collect()".
- **Body**: plain English, short sentences. What the code does, the concrete situation in
  which that goes wrong, what happens then. End with one sentence on the fix. Name
  functions and fields in backticks. No preamble, no praise, no hedging.
- **Lines**: `path` and `line` in the new version of the file, on lines the diff adds or
  shows as context. Use `startLine` when the problem spans a few lines. Anchor on the
  code that is wrong, not on the function signature above it.

## 4. Account for earlier findings

For each entry in `previous.openFindings`, check the code at `headSha`:

- **Fixed**, or no longer applies: add its `threadId` to `resolved`.
- **Still there**: include it in `findings` again with its `threadId`. It is not posted a
  second time; the summary links to the original thread. Read the thread's `replies`
  first: if the author explained why it is intended and they are right, resolve it.

The script refuses to post until every open finding is one or the other. This is what
makes a fixed finding disappear and keeps the score honest for the current commit.

## 5. Write the review file and post

Write `review.json`:

```json
{
  "impact": "medium",
  "headline": "The change affects how coupon codes are applied at checkout.",
  "verdict": "Fix the double discount before merging; the expiry check is not blocking.",
  "summary": "Lets a cart hold one coupon and applies it when the order total is computed.",
  "changes": ["Checkout shows the discounted total before payment."],
  "diagram": null,
  "findings": [
    {
      "severity": "P1",
      "security": false,
      "title": "Retried checkouts discount twice",
      "body": "`applyCoupon` subtracts the discount from `cart.total` and saves it. When the payment step fails and the client retries, `applyCoupon` runs again on the already discounted total. A 20% coupon becomes 36% after one retry.\n\nCompute the discount from the undiscounted subtotal each time instead of updating `cart.total` in place.",
      "path": "src/checkout/applyCoupon.ts",
      "startLine": 41,
      "line": 44
    }
  ],
  "resolved": []
}
```

- `impact`: `low`, `medium`, `high` or `critical` — how much of the product the change
  can affect if it is wrong, whatever the findings.
- `headline`: one sentence on what the change touches.
- `verdict`: one or two sentences. With no findings, say it appears safe to merge. With
  blocking findings, say what has to be fixed first.
- `summary` and `changes`: what the PR does, for someone who has not read it. One
  sentence, then up to four bullets.
- `diagram`: Mermaid source (usually a `sequenceDiagram`) when the PR adds or changes a
  flow between several parts; otherwise `null`.
- `checked` (optional): bullets on what you verified and found sound. Use it when the
  change looks risky and the review is clean or nearly clean, so the reader knows the
  risky part was looked at. Leave it out otherwise.
- Order `findings` most severe first.

You do not set the score. The script derives it from the findings: 5 with none, 4 with
only `P2`s or a single `P1`, then one lower per further `P1`, and 0 with any `P0`.

```bash
node scripts/review.mjs post --pr <url-or-number> --sha <headSha> --review review.json
```

It posts one review holding the new inline comments, resolves the threads you listed,
creates or edits the single summary comment, and completes the `Paradev Review` check
run on `headSha`: success at 5/5, failure below, with the score as its title.

Exit codes:

- `0`: posted. Report the score and the summary link.
- `3`: a newer commit was pushed while you were reviewing. Nothing was posted, and
  nothing should be: another run owns the new commit. The old commit's check is marked
  cancelled. Stop.
- anything else: read the message, fix `review.json`, and run it again. If the review
  cannot be finished, run `node scripts/review.mjs fail --pr <…> --sha <headSha> --reason
  "<why>"` so the check does not sit in progress.

The check fails at 4/5 even when the verdict says the PR is safe to merge: 5/5 means
nothing is left to fix, which is the bar a gate should hold. A team that wants `P2`-only
reviews to pass sets `--pass-score 4`.

Check runs need a GitHub App token, which is what a Paradev cloud workspace has. With a
personal access token the comments still post and the output's `check.error` says why
the check is missing; mention that in your report rather than treating it as a failure.

Options:

- `--pass-score <n>`: pass the check at this score or higher (default 5).
- `--check-name <name>`: rename the check (default `Paradev Review`).
- `--no-check`: do not create a check run.
- `--dry-run --out <dir>`: write the summary and comments to files instead of posting, to
  try the review on a PR without touching it. Pair it with `context --head <sha>`, which
  reviews the PR as it stood at that commit and sets no check and no `skip`.

## Running it on every pull request

Create a Paradev automation with two GitHub triggers on the repository, **Pull request
opened** and **Pull request pushed**, targeting a cloud environment whose repository is
the same one, on the small machine size. The prompt:

```text
Review the pull request in the trigger info above with the pr-review skill. Use its
`url`. Follow the skill exactly and post with its script. When the script has exited,
run `paradev workspaces sleep "$SUPERSET_WORKSPACE_ID"`.
```

Make `Paradev Review` a required check in branch protection to gate merging on it. A pull request opened as a draft is not reviewed until it is marked ready.

## Anti-patterns

- Posting with `gh pr review` or `gh pr comment`. Only the script posts.
- Reporting a finding you did not trace through the code at `headSha`.
- Re-reporting an open finding without its `threadId`, which posts it twice.
- Lowering or raising severity to steer the score.
- Reviewing the workspace's branch instead of the commit `context` named.
- Approving, requesting changes, pushing, or merging. This skill only comments.
