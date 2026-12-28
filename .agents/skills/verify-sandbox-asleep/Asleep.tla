---------------------------- MODULE Asleep ----------------------------
(* One cloud workspace row, its Vercel box, and every writer of status.  *)
(* Time is a small integer clock; a session is idle after Timeout ticks, *)
(* and Vercel's own timeout ends it Backstop ticks after that.           *)
EXTENDS Integers, FiniteSets

CONSTANTS MaxT, Timeout, Backstop, CAS, MaxGen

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
  name,        \* which box the row names: a wake's move names a new one
  stopName     \* the box our stop stopped

vars == <<status, expiresAt, now, box, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen, name, stopName>>

Live == status \in {"awake", "asleep"}

Session == Timeout + Backstop
IdleAt(e) == e - Backstop     \* the watch's own stop, before Vercel's

Init ==
  /\ status = "provisioning" /\ expiresAt = -1 /\ now = 0
  /\ box = "none" /\ boxExpires = 0 /\ watch = {} /\ inflight = {}
  /\ snap = "none" /\ closed = 0 /\ stopSeen = -1 /\ gen = 0 /\ snapGen = 0
  /\ name = 0 /\ stopName = -1

\* --- time, and things Vercel does on its own -------------------------
Tick ==
  /\ now < MaxT
  /\ now' = now + 1
  /\ IF box = "running" /\ now + 1 >= boxExpires THEN box' = "stopped" ELSE UNCHANGED box
  /\ UNCHANGED <<name, stopName, status, expiresAt, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen>>

Crash ==
  /\ box = "running"
  /\ box' = "stopped"
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen>>

\* --- provision: the box comes up, then the row is marked awake --------
ProvisionDone ==
  /\ status = "provisioning" /\ box = "none"
  /\ box' = "running" /\ boxExpires' = now + Session /\ gen' = gen + 1
  /\ status' = "awake" /\ expiresAt' = now + Session /\ closed' = 0
  /\ watch' = watch \cup {now + Timeout}
  /\ UNCHANGED <<name, stopName, now, inflight, snap, stopSeen, snapGen>>

\* --- wake: the row moves to a new box name, then that box is made -------
\* "none" is the row's box before it exists. The move is a compare-and-set
\* on the old name, so a second wake that read the same box moves nothing.
WakeMove ==
  /\ Live /\ box = "stopped" /\ "wake" \notin inflight
  /\ box' = "none" /\ name' = name + 1
  /\ inflight' = inflight \cup {"wake"}
  /\ UNCHANGED <<stopName, status, expiresAt, now, boxExpires, watch, snap, closed, stopSeen, gen, snapGen>>

\* A wake that finds the row's box missing makes it by that name.
WakeFindGone ==
  /\ Live /\ box = "none" /\ "wake" \notin inflight
  /\ inflight' = inflight \cup {"wake"}
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, box, boxExpires, watch, snap, closed, stopSeen, gen, snapGen>>

WakeCreate ==
  /\ "wake" \in inflight /\ box = "none"
  /\ box' = "running" /\ boxExpires' = now + Session /\ gen' = gen + 1 /\ closed' = 0
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, watch, inflight, snap, stopSeen, snapGen>>

\* The wake failed between the move and the create.
WakeAbandon ==
  /\ "wake" \in inflight /\ box = "none"
  /\ inflight' = inflight \ {"wake"}
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, box, boxExpires, watch, snap, closed, stopSeen, gen, snapGen>>

WakeRecord ==
  /\ "wake" \in inflight /\ box /= "none"
  /\ inflight' = inflight \ {"wake"}
  /\ IF Live THEN
       /\ status' = "awake" /\ expiresAt' = boxExpires
       /\ watch' = watch \cup {IdleAt(boxExpires)}
     ELSE UNCHANGED <<status, expiresAt, watch>>   \* archived meanwhile: the guard refuses
  /\ UNCHANGED <<name, stopName, now, box, boxExpires, snap, closed, stopSeen, gen, snapGen>>

\* --- keepalive top-up: extend on Vercel, then write the new expiry ----
TopUpExtend ==
  /\ status = "awake" /\ box = "running" /\ "topup" \notin inflight
  /\ boxExpires' = now + Session
  /\ inflight' = inflight \cup {"topup"}
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, box, watch, snap, closed, stopSeen, gen, snapGen>>

TopUpRecord ==
  /\ "topup" \in inflight
  /\ inflight' = inflight \ {"topup"}
  /\ IF Live THEN expiresAt' = boxExpires ELSE UNCHANGED expiresAt
  /\ UNCHANGED <<name, stopName, status, now, box, boxExpires, watch, snap, closed, stopSeen, gen, snapGen>>

\* --- our own stop (sleep, restart, spend cap): stop, then record ------
StopBox ==
  /\ status = "awake" /\ box = "running" /\ "stop" \notin inflight
  /\ box' = "stopped"
  /\ inflight' = inflight \cup {"stop"}
  /\ stopSeen' = gen /\ stopName' = name
  /\ UNCHANGED <<name, status, expiresAt, now, boxExpires, watch, snap, closed, gen, snapGen>>

StopRecord ==
  /\ "stop" \in inflight
  /\ inflight' = inflight \ {"stop"}
  /\ IF status = "awake" /\ (~CAS \/ gen = stopSeen)   \* CAS: only if no new session started since
        /\ name = stopName                              \* and the row still names the box it stopped
       THEN status' = "asleep" /\ expiresAt' = now /\ closed' = closed + 1
       ELSE UNCHANGED <<status, expiresAt, closed>>
  /\ UNCHANGED <<name, stopName, now, box, boxExpires, watch, snap, stopSeen, gen, snapGen>>

\* --- the expiry watch: fires at or after its time, maybe twice --------
\* Its idle stop is our own stop: the box stops here, StopRecord writes asleep.
WatchFire ==
  \E t \in watch : \E keep \in BOOLEAN :      \* keep = the message is delivered again later
    LET base == IF keep THEN watch ELSE watch \ {t} IN
    /\ t <= now
    /\ CASE IdleAt(expiresAt) > now ->      \* extended since: requeue, no Vercel call
            /\ watch' = base \cup {IdleAt(expiresAt)}
            /\ UNCHANGED <<status, expiresAt, closed, box, inflight, stopSeen, stopName>>
         [] box = "running" /\ IdleAt(boxExpires) > now ->  \* Sandbox.get says extended
            /\ expiresAt' = boxExpires
            /\ watch' = base \cup {IdleAt(boxExpires)}
            /\ UNCHANGED <<status, closed, box, inflight, stopSeen, stopName>>
         [] box = "running" /\ "stop" \notin inflight ->   \* idle: stopIdleSandbox, then a watch to confirm it
            /\ box' = "stopped"
            /\ inflight' = inflight \cup {"stop"}
            /\ stopSeen' = gen /\ stopName' = name
            /\ watch' = watch \cup {now}
            /\ UNCHANGED <<status, expiresAt, closed>>
         [] box = "running" ->                               \* another stop in flight: retried
            /\ UNCHANGED <<watch, status, expiresAt, closed, box, inflight, stopSeen, stopName>>
         [] OTHER ->                                         \* confirmed stopped
            /\ watch' = base
            /\ IF status = "awake" THEN status' = "asleep" /\ closed' = closed + 1
               ELSE UNCHANGED <<status, closed>>
            /\ UNCHANGED <<expiresAt, box, inflight, stopSeen, stopName>>
    /\ UNCHANGED <<name, now, boxExpires, snap, gen, snapGen>>

\* --- the 30-min reconcile: list (a snapshot), then act on it ----------
ReconcileList ==
  /\ snap = "none" /\ box /= "none"
  /\ snap' = box /\ snapGen' = gen
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, box, boxExpires, watch, inflight, closed, stopSeen, gen>>

ReconcileApply ==
  /\ snap /= "none"
  /\ snap' = "none"
  /\ IF snap = "stopped" /\ status = "awake" /\ (~CAS \/ gen = snapGen) THEN status' = "asleep" /\ closed' = closed + 1
     ELSE UNCHANGED <<status, closed>>
  /\ UNCHANGED <<name, stopName, expiresAt, now, box, boxExpires, watch, inflight, stopSeen, gen, snapGen>>

\* --- archive, then the reap --------------------------------------------
Archive ==
  /\ status \in {"provisioning", "awake", "asleep", "failed"}
  /\ status' = "archived"
  /\ UNCHANGED <<name, stopName, expiresAt, now, box, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen>>

Reap ==
  /\ status = "archived" /\ box = "running"
  /\ box' = "stopped"
  /\ UNCHANGED <<name, stopName, status, expiresAt, now, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen>>

\* --- unarchive: a running box is recorded awake and watched, a stopped one
\* asleep; a gone one is made again under a new name ----------------------
Unarchive ==
  /\ status = "archived"
  /\ CASE box = "running" ->
          /\ status' = "awake" /\ expiresAt' = boxExpires
          /\ watch' = watch \cup {IdleAt(boxExpires)}
          /\ UNCHANGED name
       [] box = "stopped" ->
          /\ status' = "asleep"
          /\ UNCHANGED <<name, expiresAt, watch>>
       [] OTHER ->
          /\ status' = "provisioning" /\ name' = name + 1 /\ expiresAt' = -1
          /\ UNCHANGED watch
  /\ UNCHANGED <<stopName, now, box, boxExpires, inflight, snap, closed, stopSeen, gen, snapGen>>

\* --- the wait's retire: an asleep row past its wait, or a create stuck in
\* provisioning, fails under a new name and its box is deleted. A wake in
\* flight holds an open boot, which keeps the row; a running box is stopped
\* first and the row kept for the next pass.
Retire ==
  /\ status \in {"asleep", "provisioning"} /\ "wake" \notin inflight /\ box /= "running"
  /\ status' = "failed" /\ name' = name + 1 /\ box' = "none"
  /\ UNCHANGED <<stopName, expiresAt, now, boxExpires, watch, inflight, snap, closed, stopSeen, gen, snapGen>>

Done == now = MaxT /\ UNCHANGED vars

Next ==
  \/ Tick \/ Crash \/ ProvisionDone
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

\* The row is awake only if its box is running or a stop is still being recorded.
AwakeMeansRunning ==
  (status = "awake" /\ box /= "running") =>
    \/ "stop" \in inflight
    \/ watch /= {}            \* the watch will catch it
    \/ snap /= "none"         \* or the reconcile is mid-sweep

=============================================================================
