---
name: verify-sandbox-asleep
description: Model-check the cloud workspace sleep state machine with TLA+. Run when changing cloud workspace status writes: wake, stop, archive, the expiry watch, the reconcile.
---

# Verify the sandbox asleep state machine

`Asleep.tla` models one cloud workspace row, its Vercel box, and every code path that writes
`cloud_workspaces.status`, `sandbox_expires_at`, `sandbox_session_id`, or a drive-layout row's
`provider_sandbox_id`. TLC checks every
interleaving of those writers inside small bounds. Run it before you change any of them.

```bash
.agents/skills/verify-sandbox-asleep/run.sh                     # must print "No error has been found"
.agents/skills/verify-sandbox-asleep/run.sh Asleep-broken.cfg   # must fail NeverAsleepWhileRunning
.agents/skills/verify-sandbox-asleep/run.sh Asleep-moved-box.cfg # must fail NeverAsleepOverMovedBox
```

`run.sh` needs Java 17 or later and downloads `tla2tools.jar` once into `~/.cache/tla`. It runs
one TLC worker, so a failure always prints the shortest trace. A pass takes about 60 s and finds
5,129,632 distinct states at depth 32. The rows without a drive (`layout = FALSE`) are 1,923,207 of
them.

## The rules

- **NeverAsleepWhileRunning**: a row says `asleep` only while its box is stopped or a wake is
  between its Vercel call and its DB write. Harm if broken: the sidebar shows a running box as
  asleep, and the work in it looks gone.
- **AwakeMeansRunning**: a row says `awake` over a stopped box only while a stop is being
  recorded, a watch message is queued, or the reconcile is mid-sweep. Harm if broken: a stopped
  box shows as awake and nothing corrects it.
- **NeverAsleepOverMovedBox**: our stop writes asleep only while the row still names the box it
  stopped. Harm if broken: a wake that found the box stopping and moved the row to a new box is
  marked asleep over its running box, and the stop's boot end lands on the wake's new boot.
- **ClosedOnce** (defined, not checked): a boot row is closed at most once. Harm if broken: the
  meter bills one session twice.

## Coverage record

Synced with commit `c350c826`. Paths are under `packages/trpc/src/`.

| Action | Code |
| --- | --- |
| `ProvisionDone` | `provisionCloudWorkspace` in `router/cloud-workspace/provision.ts`: `provisionSandbox`, the transition to `awake`, then `recordSandboxAwake` |
| `WakeResume` / `WakeRecord` | `wakeCloudWorkspace` in `router/cloud-workspace/wake.ts`: `wakeSandbox` in `lib/sandbox/vercel.ts`, then `recordSandboxAwake` in `router/cloud-workspace/sandbox-expiry.ts`. A wake that read the box running and resumed it after a timeout stop is the same `WakeResume`: the box was stopped when the call resumed it. A row with a drive never resumes: its wake passes `onlyIfRunning` |
| `WakeMove` / `WakeCreate` / `WakeRecord` | a row with a drive whose box is stopped: `settleWorkspaceNow`, then `authorizeBoot`, then `nameBox` in `wake.ts` (the row moves to `nextSandboxNameFor` where it still names the old box and is `awake` or `asleep`), then `provisionOnDrive` in `vercel.ts` makes that box, then `recordSandboxAwake`. The old box is deleted after; no row names it, so the model drops it |
| `WakeFindGone` | a row with a drive whose box `wakeSandbox` finds gone (`SandboxUnavailableError`): the same settle and authorize, then `nameBox` with the row's own name, a write that changes nothing but is refused when the row no longer names that box, then `provisionOnDrive` makes the box by that name. A box another wake is still creating reads gone too; its name is taken, so the create waits for that box and boots it |
| `WakeAbandon` | any failure between the move and the create: a drive that stays attached past the wait, a failed create. A refused `authorizeBoot` comes before the move and writes nothing. |
| `TopUpExtend` / `TopUpRecord` | `sandbox.keepalive` in `router/sandbox/sandbox.ts`: `topUpSandboxSession`, then `recordSandboxAwake` |
| `StopBox` / `StopRecord` | `stopAndSnapshot` or `stopSandbox`, then `recordSandboxAsleep` in `router/cloud-workspace/sandbox-sleep.ts`, which the sites that pass `box` refuse once the row names another box (most sites call it through `recordBoxStopped`, which first writes the boot's end reason, a write the model leaves out), from `cloudWorkspace.sleep` (`cloud-workspace.ts`), `restartCloudWorkspace` and `wakeAfterStop` (`wake.ts`; `environment.promote` calls `wakeAfterStop` after the snapshot in `promoteSandboxToEnvironment` stopped the source, so `StopBox` there is the snapshot), a refused `wakeCloudWorkspace` whose own call resumed the box (it records that session awake first, a `WakeRecord`, then stops it; a refusal for a box another wake resumed stops nothing), and the spend-cap stops in `meter.ts` (`settleBoot`, `settleOrganizationNow`, the refused adopt in `adoptRunningBoxes`) |
| `WatchFire` | `watchSandboxExpiry` in `sandbox-expiry.ts`, queued by `queueWatch` through `publishCloudWorkspaceJob` (`jobs.ts`), served by `apps/api/src/app/api/cloud-workspaces/sandbox-expiry/route.ts`. It fires at the idle stop, `Backstop` before Vercel's timeout. A box still running past it goes through `stopIdleSandbox` in `lib/sandbox/vercel.ts`, then `recordBoxStopped`, then `queueConfirmWatch`: the idle branch is a `StopBox` whose message stays queued |
| `ReconcileList` / `ReconcileApply` | `reconcileCloudWorkspaces` in `sandbox-expiry.ts`: `listActiveWorkspaceSandboxes`, then `syncSandboxExpiries` against each listing's `currentSessionId`; a stopped listing goes through `recordStopSeen` in `sandbox-sleep.ts` (`recordSandboxAsleep`, with the end reason first when the recorded expiry has passed) |
| `Archive` | `archiveCloudWorkspace` in `router/cloud-workspace/archive.ts`: the transition to `archived`, then `queueReap`. Called by `cloudWorkspace.delete` and, for a member purged from an organization that stays, by `releaseDepartingMemberCloud` in `lib/organization-teardown/` |
| `Reap` | the stop stage of `reapArchivedCloudWorkspace` in `reap.ts`, and the `queueReap` fallback that stops at once when the stop cannot be queued. Both call `recordSandboxAsleep`, which on an archived row writes only the expiry and session id |
| `Tick` / `Crash` | Vercel ends a session at its timeout (the backstop, `Backstop` after the idle stop), or a session fails on its own |
| `CAS` | `stillStoppedSession` in `sandbox-sleep.ts` (asleep writes) and the new-session rule in `markAwake` (awake writes) |

When you add, remove or reorder a writer, change its action here and in `Asleep.tla`, run both
configs, and set the sync commit to the commit that holds the change.

## Bounds

- `MaxT = 6` clock ticks, `Timeout = 2` ticks to the idle stop, `Backstop = 1` tick more to
  Vercel's timeout, `MaxGen = 3` sessions.
- One workspace, with a drive and without (`layout`, chosen at the start).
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
  apart, and a wake beside a restart. A drive wake that finds another wake's boot open with no
  session waits for it before it reads the box, and writes nothing while it waits
  (`joinBootUnderWay` in `wake.ts`).
- A crashed box that still reads `running` until something stops it. On a row with a drive,
  `wakeSandbox` tells it from a booting box once Vercel's edge says host-service is not
  listening: one command probe that hangs or ends in a 500 after 2 s, and it throws `SandboxCrashedError`;
  `wake.ts` stops it and then moves the row. That is the model's `Crash` followed by `WakeMove`.
- The legacy output mapper (`client-status.ts`), which renames statuses on the way out to old
  clients and writes nothing.
- Unarchive inside the grace period.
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
  - The model's `WakeResume` always reaches `WakeRecord`. In the code a wake can resume the box
    and then fail before it records (host-service misses the ready deadline). The confirm watch
    that the idle stop queues then finds the box; while Vercel reports the new session `pending`
    it queues one more watch instead of reading the box as stopped, for up to 2 minutes after
    the recorded expiry. The reconcile and an address read record nothing for a `pending` box.
  - The model treats `WatchFire`'s provider read and its write as one step. The code reads, then
    writes; the same session guard covers the gap.
  - The idle stop's check and stop are one step in the model. The code reads the box, checkpoints it,
    reads it again and stops it only if it was not extended meanwhile; an extension after that
    second read meets a box that is stopping, as it does after any `StopBox`. Its confirm watch
    fires about 5 s after the stop in the code, and at any later time in the model.
  - `WatchFire`'s "still running" branch only moves the expiry in the model. The code calls
    `recordSandboxAwake`, which can also flip an `asleep` row to `awake`, but only for a session
    the row has not recorded.
  - The reconcile's awake path and `cloudWorkspace.access` without `wake` also write from a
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

A pass with far fewer than 5,091,258 distinct states means a guard or `Bound` cut the search
short. Treat that as a broken run, not a pass.

## Proof that the check can fail

`Asleep-broken.cfg` sets `CAS = FALSE`. It must fail `NeverAsleepWhileRunning` in 6 states:
`ProvisionDone`, `StopBox`, `WakeResume`, `WakeRecord`, `StopRecord`. Our stop reads session 1 and
stops the box, another client's wake starts session 2 and records it, and the stale stop record
writes `asleep` over a running box. Run it after every change to the model. If it passes, the
model no longer exercises the guard.

The code has the same proof. Make `stillStoppedSession` return `undefined`, and these tests in
`router/cloud-workspace/sandbox-expiry.test.ts` fail: "a confirmed stop marks the row asleep…",
"our stop writes asleep only while the row still records the session it stopped" and "the
reconcile writes asleep only while the row still records the listed session". Each stop site
has a test that fails when it passes no session: `cloudWorkspace.sleep` in
`cloud-workspace.test.ts`, `restartCloudWorkspace` in `wake.test.ts`, the spend-cap stop in
`meter.test.ts`, both reap stops in `reap.test.ts`, and the watch and the reconcile in
`sandbox-expiry.test.ts`. Run them from `packages/trpc`, where `bunfig.toml` preloads the test env.
