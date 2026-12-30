type RowsSource = "memory" | "stored" | "live";
type LeftBy = "closed" | "switched" | "background";
type StartedFrom = "press" | "mount" | "switch";

/** What the chat views know. A report replaces only the facts it names. */
export interface ChatOpenProgress {
	/** Where the first history rows came from; null while there are none. */
	rowsSource?: RowsSource | null;
	rowsDrawn?: true;
	/** The whole history is here and has nothing to draw. */
	empty?: boolean;
	items?: number;
	storedItems?: number | null;
	seedAttempt?: true;
	seedReady?: boolean;
	streamOpen?: boolean;
	promptsHeld?: boolean;
	stopped?: boolean;
	resumed?: true;
}

export interface ChatOpenScreen {
	/** Stays the same when a resumed chat replaces the session. */
	chatKey: string | null;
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
	startedAt: number;
	startedFrom: StartedFrom;
	appStart: "cold" | "warm";
	screen: ChatOpenScreen | null;
	cloudStatusAtOpen: string | null;
	created: boolean;
	replaced: boolean;
	seedAttempts: number;
	progress: Omit<ChatOpenProgress, "seedAttempt">;
	reached: Partial<Record<Milestone, number>>;
	sent: boolean;
}

function newOpen(
	start: Pick<ChatOpen, "startedAt" | "startedFrom" | "appStart">,
): ChatOpen {
	return {
		...start,
		screen: null,
		cloudStatusAtOpen: null,
		created: false,
		replaced: false,
		seedAttempts: 0,
		progress: {},
		reached: {},
		sent: false,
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
		at === undefined ? null : Math.max(0, at - open.startedAt);
	return {
		home: screen?.home ?? null,
		cloud_status_at_open: open.cloudStatusAtOpen,
		app_start: open.appStart,
		started_from: open.startedFrom,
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
		seed_attempts: open.seedAttempts,
		item_count: progress.items ?? null,
		stored_item_count: progress.storedItems ?? null,
	};
}

/** Times each chat a workspace screen opens and sends one event for it, when it settles or when the user leaves first. */
export function createChatOpenTracker({
	startedAt,
	pressed,
	appStart,
	send,
}: {
	startedAt: number;
	pressed: boolean;
	appStart: "cold" | "warm";
	send: (event: ChatOpenEvent) => void;
}) {
	let open = newOpen({
		startedAt,
		startedFrom: pressed ? "press" : "mount",
		appStart,
	});

	const finish = (leftBy: LeftBy | null, now: number) => {
		if (open.sent) return;
		const kind = open.screen?.kind;
		if (open.created || (kind !== "chat" && kind !== "unknown")) return;
		open.sent = true;
		send(eventOf(open, leftBy, now));
	};

	const advance = (now: number) => {
		const held = holds(open);
		for (const milestone of MILESTONES)
			if (held[milestone]) open.reached[milestone] ??= now;
		if (open.screen?.kind === "chat" && hasSettled(open)) finish(null, now);
	};

	return {
		screen(next: ChatOpenScreen, now: number) {
			const last = open.screen;
			const switched =
				!!last?.chatKey && !!next.chatKey && last.chatKey !== next.chatKey;
			if (switched) {
				// The screen tried a remembered session that is gone: still the same open.
				const fellBack =
					!open.sent &&
					!open.created &&
					!last.listed &&
					open.reached.firstRows === undefined;
				if (!fellBack) {
					finish("switched", now);
					open = newOpen({
						startedAt: now,
						startedFrom: "switch",
						appStart: "warm",
					});
				}
			} else if (last?.sessionId && next.sessionId) {
				open.replaced ||= last.sessionId !== next.sessionId;
			}
			open.screen = next.chatKey
				? next
				: {
						...next,
						chatKey: last?.chatKey ?? null,
						sessionId: last?.sessionId ?? null,
					};
			open.created ||= next.creating;
			open.cloudStatusAtOpen ??= next.cloudStatus;
			advance(now);
		},
		report({ seedAttempt, ...progress }: ChatOpenProgress, now: number) {
			if (open.sent) return;
			if (seedAttempt) open.seedAttempts += 1;
			const rowsSource = open.progress.rowsSource ?? progress.rowsSource;
			open.progress = { ...open.progress, ...progress, rowsSource };
			advance(now);
		},
		leave(leftBy: LeftBy, now: number) {
			finish(leftBy, now);
		},
	};
}
