---------------------------- MODULE Asleep ----------------------------
(* One cloud workspace row, its Vercel box, and every writer of status.  *)
(* Time is a small integer clock; a session lasts Timeout ticks, and      *)
(* Vercel stops it up to MaxLate ticks after that.                       *)
EXTENDS Integers, FiniteSets

CONSTANTS MaxT, Timeout, MaxLate, ConfirmWait, CAS, RunningIsAwake, MaxGen

VARIABLES
  status,      \* cloud_workspaces.status
  expiresAt,   \* cloud_workspaces.sandbox_expires_at, or -1 for never observed
  now,         \* the clock
  box,         \* Vercel's truth: "none" | "running" | "stopped"
  boxExpires,  \* Vercel's real session end while running
  watch,       \* QStash messages: set of fire times (delivery may be late or duplicated)
  inflight,    \* writers between their Vercel call and their DB write
  snap,        \* the reconcile's listing: "none" | "running" | "stopped"
  closed,      \* how many times the open boot row was closed
  stopSeen,    \* the session id our stop read before it stopped the box (for a compare-and-set)
  gen,         \* Vercel's current session id: a new one per session
  snapGen,     \* the session id the reconcile's listing carried
  snapExpires, \* the session end the listing carried, or -1 when it was not running
  gaveUp,      \* the watch stopped asking about this session: the reconcile is left
  name,        \* which box the row names: a wake's move names a new one
  stopName     \* the box our stop stopped

vars == <<status, expiresAt, now, box, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp, name, stopName>>

Live == status \in {"awake", "asleep"}

Init ==
  /\ status = "provisioning" /\ expiresAt = -1 /\ now = 0
  /\ box = "none" /\ boxExpires = 0 /\ watch = {} /\ inflight = {}
  /\ snap = "none" /\ closed = 0 /\ stopSeen = -1 /\ gen = 0 /\ snapGen = 0
  /\ snapExpires = -1 /\ gaveUp = FALSE
  /\ name = 0 /\ stopName = -1

\* --- time, and things Vercel does on its own -------------------------
Tick ==
  /\ now < MaxT
  /\ box = "running" => now < boxExpires + MaxLate
  /\ now' = now + 1
  /\ UNCHANGED <<name, stopName, status, expiresAt, box, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

TimeoutStop ==
  /\ box = "running" /\ now >= boxExpires
  /\ box' = "stopped"
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

Crash ==
  /\ box = "running"
  /\ box' = "stopped"
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

\* --- provision: the box comes up, then the row is marked awake --------
ProvisionDone ==
  /\ status = "provisioning" /\ box = "none"
  /\ box' = "running" /\ boxExpires' = now + Timeout /\ gen' = gen + 1
  /\ status' = "awake" /\ expiresAt' = now + Timeout /\ closed' = 0
  /\ watch' = watch \cup {now + Timeout} /\ gaveUp' = FALSE
  /\ UNCHANGED <<name, stopName, now, inflight, snap, stopSeen, snapGen, snapExpires>>

\* --- wake: the row moves to a new box name, then that box is made -------
\* "none" is the row's box before it exists. The move is a compare-and-set
\* on the old name, so a second wake that read the same box moves nothing.
WakeMove ==
  /\ Live /\ box = "stopped" /\ "wake" \notin inflight
  /\ box' = "none" /\ name' = name + 1
  /\ inflight' = inflight \cup {"wake"}
  /\ UNCHANGED <<stopName, status, expiresAt, now, boxExpires, watch, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

\* A wake that finds the row's box missing makes it by that name.
WakeFindGone ==
  /\ Live /\ box = "none" /\ "wake" \notin inflight
  /\ inflight' = inflight \cup {"wake"}
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, box, boxExpires, watch, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

WakeCreate ==
  /\ "wake" \in inflight /\ box = "none"
  /\ box' = "running" /\ boxExpires' = now + Timeout /\ gen' = gen + 1 /\ closed' = 0
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, watch, inflight, snap, stopSeen, snapGen, snapExpires, gaveUp>>

\* The wake failed between the move and the create: it queues a watch.
WakeAbandon ==
  /\ "wake" \in inflight /\ box = "none"
  /\ inflight' = inflight \ {"wake"}
  /\ watch' = watch \cup {now}
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, box, boxExpires, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

WakeRecord ==
  /\ "wake" \in inflight /\ box /= "none"
  /\ inflight' = inflight \ {"wake"}
  /\ IF Live THEN
       /\ status' = "awake" /\ expiresAt' = boxExpires
       /\ watch' = watch \cup {boxExpires} /\ gaveUp' = FALSE
     ELSE UNCHANGED <<status, expiresAt, watch, gaveUp>>   \* archived meanwhile: the guard refuses
  /\ UNCHANGED <<name, stopName, now, box, boxExpires, snap, closed, stopSeen, gen, snapGen, snapExpires>>

\* --- keepalive top-up: extend on Vercel, then write the new expiry ----
TopUpExtend ==
  /\ status = "awake" /\ box = "running" /\ "topup" \notin inflight
  /\ boxExpires' = now + Timeout
  /\ inflight' = inflight \cup {"topup"}
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, box, watch, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

TopUpRecord ==
  /\ "topup" \in inflight
  /\ inflight' = inflight \ {"topup"}
  /\ IF Live THEN expiresAt' = boxExpires ELSE UNCHANGED expiresAt
  /\ IF status = "awake" /\ expiresAt <= now          \* a passed expiry has no watch ahead of it
       THEN watch' = watch \cup {boxExpires} /\ gaveUp' = FALSE
       ELSE UNCHANGED <<watch, gaveUp>>
  /\ UNCHANGED <<name, stopName, status, now, box, boxExpires, snap, closed, stopSeen, gen, snapGen, snapExpires>>

\* --- our own stop (sleep, restart, spend cap): stop, then record ------
StopBox ==
  /\ status = "awake" /\ box = "running" /\ "stop" \notin inflight
  /\ box' = "stopped"
  /\ inflight' = inflight \cup {"stop"}
  /\ stopSeen' = gen /\ stopName' = name
  /\ UNCHANGED <<name, status, expiresAt, now, boxExpires, watch, snap, closed, gen, snapGen, snapExpires, gaveUp>>

StopRecord ==
  /\ "stop" \in inflight
  /\ inflight' = inflight \ {"stop"}
  /\ stopSeen' = -1 /\ stopName' = -1
  /\ IF status = "awake" /\ (~CAS \/ gen = stopSeen)   \* CAS: only if no new session started since
        /\ name = stopName                              \* and the row still names the box it stopped
       THEN status' = "asleep" /\ expiresAt' = now /\ closed' = closed + 1
       ELSE UNCHANGED <<status, expiresAt, closed>>
  /\ UNCHANGED <<name, now, box, boxExpires, watch, snap, gen, snapGen, snapExpires, gaveUp>>

\* --- the expiry watch: fires at or after its time, maybe twice --------
WatchFire ==
  \E t \in watch : \E keep \in BOOLEAN :      \* keep = the message is delivered again later
    LET base == IF keep THEN watch ELSE watch \ {t} IN
    /\ t <= now
    /\ CASE expiresAt > now ->      \* extended since: requeue, no Vercel call
            /\ watch' = base \cup {expiresAt}
            /\ UNCHANGED <<status, expiresAt, closed, gaveUp>>
         [] expiresAt <= now /\ box = "running" /\ boxExpires > now ->   \* extended on Vercel only
            /\ expiresAt' = boxExpires
            /\ watch' = base \cup {boxExpires} /\ gaveUp' = FALSE
            /\ UNCHANGED <<status, closed>>
         [] expiresAt <= now /\ box = "running" /\ boxExpires <= now ->  \* Vercel is late to stop it
            /\ IF now - boxExpires <= ConfirmWait
                 THEN watch' = base \cup {now + 1} /\ UNCHANGED gaveUp
                 ELSE watch' = base /\ gaveUp' = TRUE
            /\ UNCHANGED <<status, expiresAt, closed>>
         [] OTHER ->                                         \* confirmed stopped
            /\ watch' = base
            /\ IF status = "awake" THEN status' = "asleep" /\ closed' = closed + 1
               ELSE UNCHANGED <<status, closed>>
            /\ UNCHANGED <<expiresAt, gaveUp>>
    /\ UNCHANGED <<name, stopName, now, box, boxExpires, inflight, snap, stopSeen, gen, snapGen, snapExpires>>

\* --- the 30-min reconcile: list (a snapshot), then act on it ----------
ReconcileList ==
  /\ snap = "none" /\ box /= "none"
  /\ snap' = box /\ snapGen' = gen
  /\ snapExpires' = IF box = "running" THEN boxExpires ELSE -1
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, box, boxExpires, watch, inflight, closed, stopSeen, gen, gaveUp>>

ReconcileApply ==
  /\ snap /= "none"
  /\ snap' = "none" /\ snapGen' = 0 /\ snapExpires' = -1
  /\ IF /\ \/ snap = "stopped"
           \/ ~RunningIsAwake /\ snapExpires <= now   \* reads a late stop as a stop
        /\ status = "awake" /\ (~CAS \/ gen = snapGen)
       THEN status' = "asleep" /\ closed' = closed + 1
       ELSE UNCHANGED <<status, closed>>
  /\ UNCHANGED <<name, stopName, expiresAt, now, box, boxExpires, watch, inflight, stopSeen, gen, gaveUp>>

\* --- archive, then the reap --------------------------------------------
Archive ==
  /\ status \in {"provisioning", "awake", "asleep", "failed"}
  /\ status' = "archived"
  /\ UNCHANGED <<name, stopName, expiresAt, now, box, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

Reap ==
  /\ status = "archived" /\ box = "running"
  /\ box' = "stopped"
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

\* --- unarchive: a running box is recorded awake and watched, a stopped one
\* asleep; a gone one is made again under a new name ----------------------
Unarchive ==
  /\ status = "archived"
  /\ CASE box = "running" ->
          /\ status' = "awake" /\ expiresAt' = boxExpires
          /\ watch' = watch \cup {boxExpires} /\ gaveUp' = FALSE
          /\ UNCHANGED name
       [] box = "stopped" ->
          /\ status' = "asleep"
          /\ UNCHANGED <<name, expiresAt, watch, gaveUp>>
       [] OTHER ->
          /\ status' = "provisioning" /\ name' = name + 1 /\ expiresAt' = -1
          /\ UNCHANGED <<watch, gaveUp>>
  /\ UNCHANGED <<stopName, now, box, boxExpires, inflight, snap, closed, stopSeen, gen, snapGen, snapExpires>>

\* --- the wait's retire: an asleep row past its wait, or a create stuck in
\* provisioning, fails under a new name and its box is deleted. A wake in
\* flight holds an open boot, which keeps the row; a running box is stopped
\* first and the row kept for the next pass.
Retire ==
  /\ status \in {"asleep", "provisioning"} /\ "wake" \notin inflight /\ box /= "running"
  /\ status' = "failed" /\ name' = name + 1 /\ box' = "none"
  /\ UNCHANGED <<stopName, expiresAt, now, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen, snapExpires, gaveUp>>

Done == now = MaxT /\ UNCHANGED vars

Next ==
  \/ Tick \/ TimeoutStop \/ Crash \/ ProvisionDone
  \/ WakeMove \/ WakeFindGone \/ WakeCreate \/ WakeAbandon
  \/ WakeRecord \/ TopUpExtend \/ TopUpRecord
  \/ StopBox \/ StopRecord \/ WatchFire
  \/ ReconcileList \/ ReconcileApply \/ Archive \/ Reap
  \/ Unarchive \/ Retire \/ Done

Spec == Init /\ [][Next]_vars

\* Bound: at most MaxGen sessions and box names per run of the model; wakes do not advance the clock.
Bound == gen <= MaxGen /\ name <= MaxGen /\ closed <= 2 /\ Cardinality(watch) <= 3

\* --- the rules ----------------------------------------------------------
\* A row never says asleep while its box runs, unless a wake is mid-flight.
NeverAsleepWhileRunning ==
  (status = "asleep" /\ box = "running") => "wake" \in inflight

\* A boot row is closed at most once.
ClosedOnce == closed <= 1

\* The row is awake only if its box is running or something will still correct it.
AwakeMeansRunning ==
  (status = "awake" /\ box /= "running") =>
    \/ "stop" \in inflight
    \/ watch /= {}            \* the watch will catch it
    \/ snap /= "none"         \* or the reconcile is mid-sweep
    \/ gaveUp /\ box = "stopped"   \* or its next sweep lists the stopped box
    \/ gaveUp /\ "wake" \in inflight   \* or the wake records it, or queues a watch

=============================================================================
