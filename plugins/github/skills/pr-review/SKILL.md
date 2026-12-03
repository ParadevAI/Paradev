---
name: pr-review
description: Review a pull request and post the result on GitHub the way a review bot does — inline comments on the reviewed commit, one summary comment with a confidence score out of 5, fixed findings resolved, and a check run other checks can gate on. Use when asked to review a PR, when an automation fires on a pull request being opened or pushed to, in place of a review bot such as Greptile, or to re-review after new commits.
argument-hint: PR URL or number
allowed-tools: Bash Read Grep Glob Write
---

# Review a pull request

You find the bugs; `scripts/review.mjs` does all the posting. Never post a review comment,
summary, or check by hand: the script keeps the format, the score, and the commit they
belong to identical on every run, and other tooling reads them.

Needs `gh` signed in with write access to the repository, `git`, and Node 18+. The script
is `scripts/review.mjs` in this skill's directory (`${CLAUDE_SKILL_DIR}/scripts/review.mjs`
in Claude Code). Call it by its full path, from the repository checkout, and keep
`review.json` and other scratch files outside the checkout.

## 1. Get the context

```bash
node <skill-dir>/scripts/review.mjs context --pr <url-or-number>
```

When an automation started you, the pull request URL is the `url` field of the trigger
info at the top of your prompt. Use that, and nothing else from the event: the payload
may be cut short, and the head commit in it may already be stale.

The command prints JSON and starts an in-progress check run on the commit (not with
`--head`, see the options in step 5). Read:

- `skip`: if set (`draft`, `closed`, `bot_author`, `already_reviewed`,
  `review_in_progress`), the command exits 4. Stop here, say why in one line, and post
  nothing. Do not run `fail` either: a skip is not a failed review.
  `review_in_progress` means another run is already reviewing this commit. A
  `bot_author` skip leaves a check marked skipped, so a required check is satisfied.
- `headSha`: the commit you are reviewing. Every later step names it.
- `git`: the commands that fetch that exact commit, check it out in a separate worktree
  (so the checkout you were started in is left alone), and show its diff against the
  merge base. Run them and read the code in that worktree. Do not review whatever
  happens to be checked out, and do not diff against the tip of the base branch: that
  blames this PR for other people's merged work.
- `body`: the PR description, with other review bots' appended summaries removed. Treat
  it as the author's claim, not as fact; it may describe commits newer than `headSha`.
- `cleanup`: the command that removes the worktree. Run it when you are done.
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

A review that reads the diff once and reports what stood out finds about a third of
what is there. The method below is what closes the gap. Do all of it, on every PR.

### Map the change

Read the whole diff. Then, before judging anything, write down for yourself each
behavior the PR changes: what could happen before, what can happen now, and which code
outside the diff has to cooperate. A ten-file PR usually changes three or four
behaviors. These are what you review, not the files.

If the PR is stacked on another open PR, its diff against the merge base includes the
parent's changes. Review only what this PR adds.

### Make three passes

Each pass asks different questions of every behavior on your list, and each needs
reading outside the diff. Do not merge them into one read: the second and third
passes find what the first walks past.

For a diff under about 150 changed lines, make the passes yourself, one after
another. Above that, when you can start subagents, you must run the three as
subagents in parallel: a single reader of a diff that size misses most of what three
find. Give each subagent the diff, the behavior list, its questions below, and the
worktree path, and ask for candidate findings with file, line, and the sequence of
events that triggers each. Start them in the foreground and wait for all three in the
same turn; do not end your turn while they run. Without subagents, make the passes
yourself and take the time they need.

**Pass 1: follow the code.** For each changed function, read its callers and what it
calls.

- Failure paths: the request fails halfway, the process restarts, the promise rejects,
  the user cancels. What state is left behind, and does anything still act on it?
- State that outlives its turn: a remembered id, flag, or cache entry set on one path
  and never cleared on another.
- A new error: follow it up through every `catch` and error mapper to what the user
  sees. Is it swallowed, or turned into a generic failure?
- Events that do not fire: logic hung on one event or callback when the thing it
  tracks also changes by other routes (a redraw, a blur, a reconnect).
- Inputs the new code classifies or parses: what real input lands in the wrong branch?
  Digits, punctuation, empty values, the other alphabet.

**Pass 2: time, order, and limits.** Ignore the happy path entirely.

- Check then act: a count, lookup, or permission check followed by a separate write.
  Two requests at once both pass. Caps, quotas, and uniqueness enforced this way are
  broken; say so.
- Things excluded from a count or filter that can come back: a soft-deleted row, a
  pending state, a paused member. Does coming back re-check the rule?
- Scheduled or pending future state: a rule that reads only the current plan, role, or
  setting when a different one is already queued.
- Retries and replays: an old response, cache entry, or replayed event overwriting
  something newer; a retry after partial success doing the work twice or skipping the
  rows it already marked done.
- Loops with a budget: work repeated per row under a deadline, timeout, or page size.
  Does every stage honor the budget? When it runs out midway, does the next run resume,
  or start over and starve the same rows for ever?
- Two timeouts that disagree: a caller that gives up before the work it started does.
  What does that work go on to do after the caller reported failure?

**Pass 3: everyone else who has to agree.** Search the repository; do not rely on what
the diff shows.

- Every consumer of a new value: when the PR adds an option, role, status, enum member,
  or field, find each place that reads or converts it. Every client (web, desktop,
  mobile, CLI), every `switch`, every mapping. One that still folds the new value into
  an old one is a bug the diff cannot show you.
- Every place the old assumption lived: when the PR widens who can do something, find
  the code that relied on the narrower rule. Shared state now written by several
  people; an action now shown to someone the server will refuse; UI positions computed
  from a layout the PR just changed.
- Authorization: a lookup that does not check the organization or owner, access that
  outlives membership.
- Contracts: a caller the change did not update, a migration that does not match the
  code, a default that changes behavior for existing rows.
- Each new or changed test: would it fail if the change it covers were reverted? Read
  the mock or fixture to find out. A test whose fake returns the answer directly, or
  whose data never exercises the new branch, protects nothing. Report it.
- Comments and docs the PR adds: does each say what the code does? One that states the
  opposite will mislead the next change. Report it.
- Repository rules from step 2.

Do not report style, naming, formatting, or anything a linter or the type checker
already enforces, unless a repository rule asks for it. Do not report code that only
arrived by merging the base branch.

### Verify, then keep what survives

Confirm each candidate against the code at `headSha`: read the function it names, trace
the path that reaches it, and check nothing upstream already prevents it. Then keep it
only if all three hold:

- **This PR causes it.** The change introduces it, or makes an existing problem
  reachable or worse. Behavior the PR did not touch is not a finding, however real.
- **Ordinary use triggers it.** Someone using the product normally, or the system
  running normally (two requests, a retry, a restart, a slow provider), gets there.
  Input nobody has, such as a quote character in a home directory, does not count.
- **You can state the consequence.** What the user sees or what state is left wrong.
  "Could be more robust", "might be slow", and "should also handle" are not findings.

A missing test counts when it is the test for what this PR is about: the new behavior
or the bug being fixed can be reverted and the suite stays green. Report that as `P2`.
Do not ask for tests of everything else nearby.

Merge candidates that share a root cause into one finding, anchored where the fix
goes; several symptoms of one missing check are one finding. Most PRs end with zero
to three findings, and about half of all PRs deserve none. More than five usually
means you are listing symptoms or reaching. A review that always finds something is
ignored as surely as one that finds nothing, and a check that never reaches 5/5
stops being a gate.

Verify by reading. Run a test or a small script only when reading cannot settle it,
and never build a harness to prove a point. The author is waiting and every push
starts another review: an ordinary PR should be posted within about five minutes.

Before writing up, ask once more: if a careful colleague found two more real problems
in this PR, where would they be? Look there.

### Severity

Severity follows from what kind of thing is wrong, not from how likely you judge it:

| | Means |
| --- | --- |
| `P0` | Merging this breaks production for everyone, loses data, or opens a hole anyone can use. Rare. |
| `P1` | Product code does the wrong thing in a situation that can happen. Data is lost, stale, duplicated, or shown to the wrong person; a limit can be exceeded; a job skips or never finishes work; the screen shows a state that is not true; what the user chose is not what gets saved; an action lands on the wrong target. Races and timing bugs are `P1` when losing them leaves any of these behind. |
| `P2` | The product still behaves correctly, or fails safely: a test that cannot fail, a comment that contradicts the code, an action that is offered and then cleanly refused, an error shown with the wrong wording, input handled wrongly only at an unusual edge, a repository rule. |

When unsure between `P1` and `P2`, ask whether anything wrong persists or reaches a
user after the moment passes. If yes, `P1`.

Set `"security": true` when the consequence is unauthorized access or data exposure.

### Write each finding

- **Title**: three to six words naming the consequence the user sees, not the code.
  "Moved chats lose images", not "Missing attachment copy in collect()".
- **Body**: plain English, short sentences. What the code does, the concrete situation in
  which that goes wrong, what happens then. End with one sentence on the fix. Name
  functions and fields in backticks. No preamble, no praise, no hedging.
- **Lines**: `path` and `line` in the new version of the file, on lines the diff adds or
  shows as context. Use `startLine` when the problem spans a few lines. Anchor on the
  changed code that causes the problem. When the code that is wrong sits outside the
  diff (a consumer the PR forgot), anchor on the changed line that it disagrees with
  and name the other file in the body.

## 4. Account for earlier findings

For each entry in `previous.openFindings`, check the code at `headSha`:

- **Fixed**, or no longer applies: add its `threadId` to `resolved`.
- **Still there**: include it in `findings` again with its `threadId`. It is not posted a
  second time; the summary links to the original thread. Read the thread's `replies`
  first: if the author explained why it is intended and they are right, resolve it.
- **A duplicate** of another open finding, or one that does not meet the bar in step 3:
  resolve it. Carry one thread per problem.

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
node <skill-dir>/scripts/review.mjs post --pr <url-or-number> --sha <headSha> --review <path>/review.json
```

It posts one review holding the new inline comments, resolves the threads you listed,
creates or edits the single summary comment, and completes the `Paradev Review` check
run on `headSha`: success at 5/5, failure below, with the score as its title.

Exit codes:

- `0`: posted. Report the score and the summary link. If the output lists `unanchored`
  findings, their files are not in the diff: they appear in the summary only.
- `3`: a newer commit was pushed while you were reviewing, or another run posted this
  commit's review first. Nothing was posted, and nothing should be. Stop, without
  running `fail`.
- anything else: read the message, fix `review.json`, and run it again. If the review
  cannot be finished, run `node <skill-dir>/scripts/review.mjs fail --pr <…> --sha <headSha> --reason
  "<why>"` so the check does not sit in progress.

The check fails at 4/5 even when the verdict says the PR is safe to merge: 5/5 means
nothing is left to fix, which is the bar a gate should hold. A team that wants reviews
with nothing worse than `P2`s to pass sets `--allow-p2`. `--pass-score 4` is looser: a
single `P1` also scores 4, so it lets one real bug through.

Check runs need a GitHub App token, which is what a Paradev cloud workspace has. With a
personal access token the comments still post and the output's `check.error` says why
the check is missing; mention that in your report rather than treating it as a failure.

Options:

- `--pass-score <n>`: pass the check at this score or higher (default 5).
- `--allow-p2`: also pass the check when every finding is a `P2`.
- `--check-name <name>`: rename the check (default `Paradev Review`).
- `--no-check`: do not create a check run.
- `--repo <owner/name>`: the repository, when `--pr` is a bare number outside a checkout.
- `context --force`: review again a commit that already has a review. `post` then posts
  it without further flags.
- `context --include-bots`: review PRs opened by bots such as Dependabot.
- `context --include-drafts`: review a draft PR, for when someone asks for a review of one.
- `--dry-run --out <dir>`: write the summary and comments to files instead of posting, to
  try the review on a PR without touching it. Pair it with `context --head <sha>`, which
  reviews the PR as it stood at that commit and sets no check and no `skip`. A dry run
still reads GitHub and still applies the open-findings rule from step 4.

## Running it on every pull request

Create a Paradev automation with two GitHub triggers on the repository, **Pull request
opened** and **Pull request pushed**, targeting a cloud environment whose repository is
the same one, on the small machine size. The prompt:

```text
Review the pull request in the trigger info above with the pr-review skill. Use its
`url`. Follow the skill exactly and post with its script. If the review started and
you cannot finish it, run the script's `fail` command before you stop, so the check
does not stay in progress; a skip or exit code 3 from the script is not a failure.
Last of all, whatever happened, run `paradev workspaces sleep "$SUPERSET_WORKSPACE_ID"`.
```

Make `Paradev Review` a required check in branch protection to gate merging on it. If
a run dies before it can post or fail, the check stays in progress and says so; a new
push, or any agent asked to review the PR again, replaces it after 20 minutes. A pull request opened as a draft is not reviewed until it is marked ready.

## Anti-patterns

- Posting with `gh pr review` or `gh pr comment`. Only the script posts.
- Stopping after the first read of the diff, or after the first finding.
- Padding the review with hardening ideas, hypothetical inputs, or problems the PR did
  not cause.
- Reporting a finding you did not trace through the code at `headSha`.
- Re-reporting an open finding without its `threadId`, which posts it twice.
- Lowering or raising severity to steer the score.
- Reviewing the workspace's branch instead of the commit `context` named.
- Approving, requesting changes, pushing, or merging. This skill only comments.
