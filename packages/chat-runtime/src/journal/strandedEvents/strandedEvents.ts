import type {
	DurableEnvelope,
	DurableEvent,
	Item,
	SessionState,
	Turn,
	TurnError,
} from "@superset/chat/protocol";

export const HOST_STOPPED: TurnError = {
	message: "Commands the agent was running were stopped.",
	kind: "host_stopped",
};

/** Settles only one stopped turn's own tool calls, leaving what went to the background. */
export type StoppedTurn = { turnId: string; background: ReadonlySet<string> };

export const ACTIVE_STATUSES = new Set<SessionState["status"]>([
	"starting",
	"running",
	"awaiting_input",
]);

/**
 * What the journal still owes a session whose agent is gone: anything left
 * running or pending is settled, so no reader waits on it.
 */
export function strandedEvents(
	envelopes: Iterable<DurableEnvelope>,
	options: {
		atMs: number;
		error?: TurnError;
		idle?: boolean;
		stoppedTurn?: StoppedTurn;
	},
): DurableEvent[] {
	const unsettled = new Map<string, { settled: Item; turnId: string } | null>();
	const turns = new Map<string, Turn>();
	let session: SessionState | null = null;
	const stopped = options.stoppedTurn;
	for (const { event } of envelopes) {
		if (event.type === "item") {
			const { item, turnId } = event;
			const owed = !stopped || ownedBy(stopped, item, turnId);
			const settled = owed ? settledItem(item, options.atMs) : null;
			unsettled.set(item.id, settled && { settled, turnId });
		} else if (event.type === "turn") {
			turns.set(event.turn.id, event.turn);
		} else {
			session = event.session;
		}
	}

	const events: DurableEvent[] = [];
	for (const owed of unsettled.values()) {
		if (!owed) continue;
		events.push({ type: "item", item: owed.settled, turnId: owed.turnId });
	}
	if (stopped) return events;
	for (const turn of turns.values()) {
		if (turn.status !== "running") continue;
		events.push({
			type: "turn",
			turn: {
				...turn,
				status: "interrupted",
				completedAtMs: options.atMs,
				...(options.error ? { error: options.error } : {}),
			},
		});
	}
	if (options.idle && session && ACTIVE_STATUSES.has(session.status)) {
		events.push({
			type: "session",
			session: {
				...session,
				status: "idle",
				backgroundTasks: [],
				awaitingBackground: false,
				goal: undefined,
			},
		});
	}
	return events;
}

function ownedBy(stopped: StoppedTurn, item: Item, turnId: string): boolean {
	return (
		turnId === stopped.turnId &&
		!item.parentItemId &&
		!(item.kind === "tool_call" && item.subagent) &&
		!stopped.background.has(item.id)
	);
}

function settledItem(item: Item, atMs: number): Item | null {
	if (item.kind === "tool_call" && item.status === "running") {
		return {
			...item,
			status: "canceled",
			completedAtMs: atMs,
			...(item.subagentStatus === "running"
				? { subagentStatus: "stopped" as const }
				: {}),
		};
	}
	if (item.kind === "approval_request" && item.status === "pending") {
		return { ...item, status: "stale", completedAtMs: atMs };
	}
	return null;
}
