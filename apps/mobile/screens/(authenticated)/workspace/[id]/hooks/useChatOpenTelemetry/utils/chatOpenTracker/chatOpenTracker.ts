import type { LoadClock } from "../../../useLoadClock";

/** A copy kept on this phone, the cloud's stored copy, or the session itself. */
type RowsSource = "device" | "stored" | "live";
type LeftBy = "closed" | "switched" | "background";

/** What the chat views know. A report replaces only the facts it names. */
export interface ChatOpenProgress {
	/** Where the first history rows came from; null while there are none. */
	rowsSource?: RowsSource | null;
	rowsDrawn?: true;
	/** The whole history is here and has nothing to draw. */
	empty?: boolean;
	items?: number;
	storedItems?: number | null;
	loadAttempts?: number;
	seedReady?: boolean;
	streamOpen?: boolean;
	promptsHeld?: boolean;
	stopped?: boolean;
	resumed?: true;
}

export interface ChatOpenScreen {
	/** Changes while the clock's key stays when a resumed chat replaces the session. */
	sessionId: string | null;
	/** "unknown" may still be a chat; null is not an open to time. */
	kind: "chat" | "terminal" | "unknown" | null;
	/** The host lists the session. */
	listed: boolean;
	/** The chat is being made, not opened. */
	creating: boolean;
	home: "cloud" | "host" | null;
	cloudStatus: string | null;
	boxAnswered: boolean;
}

export type ChatOpenEvent = ReturnType<typeof eventOf>;

const MILESTONES = [
	"firstRows",
	"boxAnswered",
	"seedReady",
	"streamOpen",
	"promptReady",
] as const;
type Milestone = (typeof MILESTONES)[number];

interface ChatOpen {
	clock: LoadClock;
	start: {
		mark: number;
		startedFrom: LoadClock["startedFrom"] | "resume";
	};
	screen: ChatOpenScreen | null;
	cloudStatusAtOpen: string | null;
	created: boolean;
	replaced: boolean;
	progress: ChatOpenProgress;
	reached: Partial<Record<Milestone, number>>;
	sent: boolean;
}

function newOpen(clock: LoadClock): ChatOpen {
	return {
		clock,
		start: clock,
		screen: null,
		cloudStatusAtOpen: null,
		created: false,
		replaced: false,
		progress: {},
		reached: {},
		sent: false,
	};
}

/** The view stays while the session is replaced, so what it shows still counts. */
function resumedOpen(last: ChatOpen, now: number): ChatOpen {
	return {
		...newOpen(last.clock),
		start: { mark: now, startedFrom: "resume" },
		screen: last.screen,
		cloudStatusAtOpen: last.screen?.cloudStatus ?? null,
		progress: { ...last.progress, stopped: undefined, resumed: undefined },
	};
}

function holds(open: ChatOpen): Record<Milestone, boolean> {
	const { rowsSource, rowsDrawn, seedReady, streamOpen, promptsHeld, stopped } =
		open.progress;
	return {
		firstRows: rowsDrawn === true && !!rowsSource,
		boxAnswered: open.screen?.boxAnswered === true,
		seedReady: seedReady === true,
		streamOpen: streamOpen === true,
		promptReady:
			seedReady === true &&
			streamOpen === true &&
			promptsHeld === false &&
			stopped === false,
	};
}

function hasSettled({ reached, progress }: ChatOpen): boolean {
	const drawn =
		reached.firstRows !== undefined ||
		(reached.seedReady !== undefined && progress.empty === true);
	return (
		drawn && (reached.promptReady !== undefined || progress.stopped === true)
	);
}

function eventOf(open: ChatOpen, leftBy: LeftBy | null, now: number) {
	const { reached, progress, screen } = open;
	const since = (at: number | undefined) =>
		at === undefined ? null : Math.round(at - open.start.mark);
	return {
		home: screen?.home ?? null,
		cloud_status_at_open: open.cloudStatusAtOpen,
		started_from: open.start.startedFrom,
		chat_known: screen?.kind === "chat",
		first_rows_ms: since(reached.firstRows),
		first_rows_source:
			reached.firstRows === undefined ? null : (progress.rowsSource ?? null),
		box_answered_ms: since(reached.boxAnswered),
		seed_ready_ms: since(reached.seedReady),
		stream_open_ms: since(reached.streamOpen),
		prompt_ready_ms: since(reached.promptReady),
		duration_ms: since(now),
		left_early: leftBy !== null,
		left_by: leftBy,
		chat_stopped: progress.stopped === true,
		auto_resumed: progress.resumed === true,
		session_replaced: open.replaced,
		seed_attempts: progress.loadAttempts ?? 0,
		item_count: progress.items ?? null,
		stored_item_count: progress.storedItems ?? null,
	};
}

/** The screen tried a remembered session that is gone, so the chat it shows instead is still the same open. */
function fellBack(open: ChatOpen): boolean {
	return (
		!open.sent &&
		!open.created &&
		open.screen?.listed === false &&
		open.reached.firstRows === undefined
	);
}

/**
 * Times each chat a workspace screen opens and sends one event for it, when it
 * settles or when the user leaves first. The load clock says which open a call
 * is for: a later start is the next open, an earlier one is a chat already left.
 */
export function createChatOpenTracker(send: (event: ChatOpenEvent) => void) {
	let current: ChatOpen | null = null;

	const finish = (open: ChatOpen, leftBy: LeftBy | null, now: number) => {
		if (open.sent) return;
		const kind = open.screen?.kind;
		if (open.created || (kind !== "chat" && kind !== "unknown")) return;
		open.sent = true;
		send(eventOf(open, leftBy, now));
	};

	const advance = (open: ChatOpen, now: number) => {
		const held = holds(open);
		for (const milestone of MILESTONES)
			if (held[milestone]) open.reached[milestone] ??= now;
		if (open.screen?.kind === "chat" && hasSettled(open))
			finish(open, null, now);
	};

	const openOf = (clock: LoadClock, now: number): ChatOpen | null => {
		if (current && clock.mark < current.clock.mark) return null;
		if (!current) current = newOpen(clock);
		else if (clock.mark > current.clock.mark) {
			const last = current;
			current = newOpen(clock);
			if (fellBack(last)) {
				current.start = last.start;
				current.cloudStatusAtOpen = last.cloudStatusAtOpen;
				current.reached.boxAnswered = last.reached.boxAnswered;
			} else finish(last, "switched", now);
		}
		return current;
	};

	return {
		screen(clock: LoadClock, next: ChatOpenScreen, now: number) {
			const open = openOf(clock, now);
			if (!open) return;
			const last = open.screen;
			if (last?.sessionId && next.sessionId)
				open.replaced ||= last.sessionId !== next.sessionId;
			open.screen = next;
			open.created ||= next.creating;
			open.cloudStatusAtOpen ??= next.cloudStatus;
			advance(open, now);
		},
		report(clock: LoadClock, progress: ChatOpenProgress, now: number) {
			const open = openOf(clock, now);
			if (!open) return;
			// Only a person can resume a chat that shows as stopped.
			if (open.sent && open.progress.stopped && progress.resumed) {
				current = resumedOpen(open, now);
				advance(current, now);
				return;
			}
			const rowsSource = open.progress.rowsSource ?? progress.rowsSource;
			open.progress = { ...open.progress, ...progress, rowsSource };
			advance(open, now);
		},
		leave(leftBy: LeftBy, now: number) {
			if (current) finish(current, leftBy, now);
		},
	};
}
