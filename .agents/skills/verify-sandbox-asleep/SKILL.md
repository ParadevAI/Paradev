---
name: verify-sandbox-asleep
description: Model-check the cloud workspace sleep state machine with TLA+. Run when changing cloud workspace status writes: wake, stop, archive, the expiry watch, the reconcile.
---

# Verify the sandbox asleep state machine

`Asleep.tla` models one cloud workspace row, its Vercel box, and every code path that writes
`cloud_workspaces.status`, `sandbox_expires_at`, `sandbox_session_id`, or
`provider_sandbox_id`. TLC checks every
interleaving of those writers inside small bounds. Run it before you change any of them.

```bash
.agents/skills/verify-sandbox-asleep/run.sh                            # must print "No error has been found"
.agents/skills/verify-sandbox-asleep/run.sh Asleep-broken.cfg          # must fail NeverAsleepWhileRunning
.agents/skills/verify-sandbox-asleep/run.sh Asleep-old-reconcile.cfg   # must fail NeverAsleepWhileRunning
```

`run.sh` needs Java 17 or later and downloads `tla2tools.jar` once into `~/.cache/tla`. It runs
one TLC worker, so a failure always prints the shortest trace. A pass takes about 8 minutes, or
about 75 s with `WORKERS=12` in front, and finds 24,348,920 distinct states at depth 37. A TLC
warning means the model is wrong, even on a pass.

## The rules

- **NeverAsleepWhileRunning**: a row says `asleep` only while its box is stopped or a wake is
  between its Vercel call and its DB write. Harm if broken: the sidebar shows a running box as
  asleep, and the work in it looks gone.
- **AwakeMeansRunning**: a row says `awake` over a stopped box only while a stop is being
  recorded, a watch message is queued, or the reconcile is mid-sweep. One exception: the watch
  gave up on a box that Vercel stopped late (`gaveUp`), and the next reconcile or wake corrects
  the row. Harm if broken: a stopped box shows as awake and nothing corrects it.
- **ClosedOnce** (defined, not checked): a boot row is closed at most once. Harm if broken: the
  meter bills one session twice.

## Coverage record

Paths are under `packages/trpc/src/`.

| Action | Code |
| --- | --- |
| `ProvisionDone` | `provisionCloudWorkspace` in `router/cloud-workspace/provision.ts`: `provisionSandbox`, the transition to `awake`, then `recordSandboxAwake` |
| `WakeMove` / `WakeCreate` / `WakeRecord` | `wakeCloudWorkspace` in `router/cloud-workspace/wake.ts` never resumes a box: `wakeSandbox` in `lib/sandbox/vercel.ts` gets `onlyIfRunning`, and a box that stopped under the call has no snapshot to resume. For a row whose box is stopped: `settleWorkspaceNow`, then `authorizeBoot`, then `nameBox` in `wake.ts` (the row moves to `nextSandboxNameFor` where it still names the old box and is `awake` or `asleep`), then `provisionOnDrive` in `vercel.ts` makes that box, then `recordSandboxAwake` in `router/cloud-workspace/sandbox-expiry.ts`. The old box is deleted after; no row names it, so the model drops it |
| `WakeFindGone` | a row whose box `wakeSandbox` finds gone (`SandboxUnavailableError`): the same settle and authorize, then `nameBox` with the row's own name, a write that changes nothing but is refused when the row no longer names that box, then `provisionOnDrive` makes the box by that name. A box another wake is still creating reads gone too; its name is taken, so the create waits for that box and boots it |
| `WakeAbandon` | any failure between the move and the create: a drive that stays attached past the wait, a failed create. A refused `authorizeBoot` comes before the move and writes nothing. |
| `TopUpExtend` / `TopUpRecord` | `sandbox.keepalive` in `router/sandbox/sandbox.ts`: `topUpSandboxSession`, then `recordSandboxAwake` |
| `StopBox` / `StopRecord` | `stopAndSnapshot` or `stopSandbox`, then `recordSandboxAsleep` in `router/cloud-workspace/sandbox-sleep.ts`, which writes only while the row still names the box the caller stopped or read; a `WakeMove` since then names a new one (most sites call it through `recordBoxStopped`, which first writes the boot's end reason, a write the model leaves out), from `cloudWorkspace.sleep` (`cloud-workspace.ts`), `restartCloudWorkspace` and `wakeAfterStop` (`wake.ts`; `environment.promote` calls `wakeAfterStop` after `stopForDriveFork` stopped the source), and the spend-cap stops in `meter.ts` (`settleBoot`, `settleOrganizationNow`, the refused adopt in `adoptRunningBoxes`) |
| `WatchFire` | `watchSandboxExpiry` in `sandbox-expiry.ts` (`ConfirmWait` is `MAX_CONFIRM_WAIT_MS`), queued by `queueWatch` through `publishCloudWorkspaceJob` (`jobs.ts`), served by `apps/api/src/app/api/cloud-workspaces/sandbox-expiry/route.ts` |
| `ReconcileList` / `ReconcileApply` | `reconcileCloudWorkspaces` in `sandbox-expiry.ts`: `listActiveWorkspaceSandboxes`, then `syncSandboxExpiries` against each listing's `currentSessionId`; a stopped listing goes through `recordStopSeen` in `sandbox-sleep.ts` (`recordSandboxAsleep`, with the end reason first when the recorded expiry has passed). `RunningIsAwake` is the `!expiresAt` check: a box listed `running` past its expiry is left alone |
| `Archive` | `archiveCloudWorkspace` in `router/cloud-workspace/archive.ts`: the transition to `archived`, then `queueReap`. Called by `cloudWorkspace.delete`, by `startCloudWorkspace` in `start.ts` when the step before provisioning fails (only while the row still names the box it was created with), and, for a member purged from an organization that stays, by `releaseDepartingMemberCloud` in `lib/organization-teardown/` |
| `Unarchive` | `cloudWorkspace.unarchive` in `cloud-workspace.ts`: for a row with a drive, `describeSandbox`; a row with no recorded session first waits for the provision that may still be making its box (`withProvisionLock`). Each write applies only while the row still names the box that was read. A running box: the transition to `awake` with its address, session and expiry, then `queueWatch` in `sandbox-expiry.ts`. A stopped box: the transition to `asleep`. A box still starting, a state the model does not have: refused, and the row stays `archived`. A gone box: the transition to `provisioning` under `nextSandboxNameFor` with no session or expiry, then `queueProvision` |
| `Retire` | `retireWorkspace` in `router/cloud-workspace/wait.ts`: an `asleep` row past its wait, or one stuck in `provisioning`, goes to `failed` through `failCloudWorkspace` in the same write that renames its box, then `teardownBox` deletes the box. A wake's open boot keeps the row; a running box is stopped and the row kept for the next pass |
| `Reap` | the stop stage of `reapArchivedCloudWorkspace` in `reap.ts`, and the `queueReap` fallback that stops at once when the stop cannot be queued. Both call `recordSandboxAsleep`, which on an archived row writes only the expiry and session id |
| `Tick` / `TimeoutStop` / `Crash` | time passes; Vercel ends a session at its timeout or up to `MaxLate` later; a session fails on its own |
| `CAS` | `stillStoppedSession` in `sandbox-sleep.ts` (asleep writes) and the new-session rule in `markAwake` (awake writes). Every status write goes through `transitionCloudWorkspace` or `failCloudWorkspace` in `router/cloud-workspace/transition.ts`, and its `ALLOWED` table holds only the moves these actions make |

When you add, remove or reorder a writer, change its action here and in `Asleep.tla`, and run
all three configs.

## Bounds

- `MaxT = 6` clock ticks, `Timeout = 2` ticks per session, `MaxGen = 3` sessions
  and box names.
- Vercel stops a session at most `MaxLate = 2` ticks late. The watch asks again until
  `ConfirmWait = 1` tick past the expiry, so the model reaches both a late stop the watch sees and
  one it gives up on.
- One workspace, on its drive.
- QStash is late and duplicated: a watch message fires at any time at or after its due time, and
  `WatchFire` may keep it for another delivery.
- `Bound` also caps `closed <= 2` and three queued watch messages.

## What is left out

- Closing the boot row. The meter closes it idempotently through `stoppedAt`, so `ClosedOnce` is
  not checked.
- Health: whether host-service answers after a wake.
- More than one workspace. Each writer touches only its own row.
- The organization teardown (`teardownOrganizationCloud` in `lib/organization-teardown/`). It
  moves the row to `archived`, deletes the box, then deletes the row, so no state is left to
  check.
- The holder of a drive that `provisionOnDrive` waits out. The model assumes it is an old box
  that no row names and that is still stopping. That is true only if a stopped box never
  resumes, `wake.ts` stops a crashed box before the move, and no other code attaches the drive.
  The model does not check this. A box that breaks it keeps the drive, and every wake fails with
  "still attached to <box> (<status>)". It writes no status.
- A second wake in flight. The model has one wake flag and one box, so it cannot hold a wake that
  read the row before another wake moved it, or a wake inside another's create. Those are covered
  by tests only (the conditional writes of `nameBox` and of the `sandboxUrl` write, in
  `wake.test.ts` and `vercel.test.ts`) and by runs on real boxes: two wakes 0, 0.5 and 2.5 s
  apart, and a wake beside a restart. A wake that finds another wake's boot open with no
  session waits for it before it reads the box, and writes nothing while it waits
  (`joinBootUnderWay` in `wake.ts`).
- A crashed box that still reads `running` until something stops it. `wakeSandbox` tells it from a booting box once Vercel's edge says host-service is not
  listening: one command probe that hangs or ends in a 500 after 2 s, and it throws `SandboxCrashedError`;
  `wake.ts` stops it and then moves the row. That is the model's `Crash` followed by `WakeMove`.
- The legacy output mapper (`client-status.ts`), which renames statuses on the way out to old
  clients and writes nothing.
- The provision's own failure (`failCloudWorkspace` in `provision.ts`, and `reachablePin` in
  `router/automation/cloudDispatch.ts`). It is `Retire`'s move from `provisioning` without the wait.
- A provision that loses its row while it makes the box. `cleanupProvision` stops that box and, while
  the row still names it, calls `recordSandboxAsleep`; `Unarchive` waits for it on the provision lock.
- Where the model and the code differ, checked on 2026-11-16:
  - The model's `CAS` compares the stopped session with Vercel's current one. The code compares it
    with the session recorded on the row, which a wake writes only at `WakeRecord`. The gap allows
    a short `asleep` while a wake is in flight, which `NeverAsleepWhileRunning` permits, and
    `WakeRecord` then flips the row back because its session is new.
  - The model always knows the stopped session. In the code, Vercel can give none (`sessionIdOf`
    returns null when `currentSession()` throws), and `stillStoppedSession(null)` turns the guard
    off. So no caller may pass null while the row records a session. Each one falls back to the
    session it read before its provider call: the row's `sandboxSessionId`, or the boot's
    `vercelSessionId` in `meter.ts`. The reconcile skips a listing that has no session. Null is
    left only when the row has never recorded a session, or when the box is gone and nothing
    can wake it. Otherwise a wake between the read and the write records session 2, the null
    write lands `asleep` over it, and the new-session rule then refuses every awake report for
    session 2.
  - The model's `WakeCreate` always reaches `WakeRecord`. In the code a wake can make the box
    and then fail before it records (host-service misses the ready deadline). An expiry watch
    that reads the new session `pending` queues one more watch instead of reading the box as
    stopped, for up to 2 minutes after the recorded expiry. The reconcile and an address read
    record nothing for a `pending` box.
  - `Unarchive`'s provider read and its write are one step in the model. In the code a reap
    stop between them can write `awake` over a box that just stopped; the watch it queues
    then finds the box stopped.
  - The model treats `WatchFire`'s provider read and its write as one step. The code reads, then
    writes; the same session guard covers the gap.
  - After the watch gives up, the box stops, and a wake moves the row to a new box name and then
    fails before the create, the row says `awake` over a box that does not exist. The reconcile
    lists no box by that name, so only the next wake corrects it. `AwakeMeansRunning` allows this
    state by name (`gaveUp /\ box = "none"`).
  - `WatchFire`'s "still running" branch only moves the expiry in the model. The code calls
    `recordSandboxAwake`, which can also flip an `asleep` row to `awake`, but only for a session
    the row has not recorded.
  - The model's reconcile only writes `asleep`. The code's awake path and `cloudWorkspace.access` without `wake` also write from a
    provider read. They are not separate actions; the new-session rule and `stillStoppedSession`
    guard them.

## A real bug or a model error

TLC prints the shortest trace that breaks a rule. Replay it against the code, one step per action:

1. For each step, find the action in the coverage record and open the function it names.
2. At the step that writes the bad state, read the real `where` clause of that write.
3. If the code has a guard the model lacks, the model is wrong: fix the action and add the
   difference to "What is left out".
4. If the code writes what the model writes, it is a real bug. Write a unit test that plays the
   same interleaving and fails, then fix the code.

A pass with far fewer than 24,348,920 distinct states means a guard or `Bound` cut the search
short. Treat that as a broken run, not a pass.

## Proof that the check can fail

`Asleep-broken.cfg` sets `CAS = FALSE`. It must fail `NeverAsleepWhileRunning` in 8 states:
`ProvisionDone`, `Crash`, `ReconcileList`, `WakeMove`, `WakeCreate`, `WakeRecord`,
`ReconcileApply`. The reconcile lists session 1 stopped, a wake makes the next box and records
session 2, and the stale listing writes `asleep` over a running box. Our own stop cannot do this
any more: a wake after it names a new box, and `StopRecord` writes only while the row names the
box it stopped. Run it after every change to the model. If it passes, the
model no longer exercises the guard.

`Asleep-old-reconcile.cfg` sets `RunningIsAwake = FALSE`, the reconcile that read a box listed
`running` past its expiry as stopped. It must fail `NeverAsleepWhileRunning` in 6 states:
`ProvisionDone`, `Tick`, `Tick`, `ReconcileList`, `ReconcileApply`. The code's test is "the
reconcile records nothing for a box listed running past its expiry".

The code has the same proof for `CAS`. Make `stillStoppedSession` return `undefined`, and these tests in
`router/cloud-workspace/sandbox-expiry.test.ts` fail: "a confirmed stop marks the row asleep…",
"our stop writes asleep only while the row still records the session it stopped" and "the
reconcile writes asleep only while the row still records the listed session". Each stop site
has a test that fails when it passes no session: `cloudWorkspace.sleep` in
`cloud-workspace.test.ts`, `restartCloudWorkspace` in `wake.test.ts`, the spend-cap stop in
`meter.test.ts`, both reap stops in `reap.test.ts`, and the watch and the reconcile in
`sandbox-expiry.test.ts`. Run them from `packages/trpc`, where `bunfig.toml` preloads the test env.
