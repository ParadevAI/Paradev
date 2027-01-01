import { randomUUID } from "node:crypto";
import { realpath } from "node:fs/promises";
import { resolve, win32 } from "node:path";
import {
	askOnlyModeId,
	type ChatSelections,
	continuePrompt,
	deriveQueuedPrompts,
	deriveTimeline,
	emptySnapshot,
	isContinuePrompt,
	isStartingMode,
	outlineSnapshot,
	promptCount,
	reduceMany,
	SELECTION_CATEGORIES,
	type SelectionCategory,
	type SessionOutline,
	type SessionSnapshot,
	type StoredItem,
	selectionCategoryOf,
	selectionKey,
	sessionSelections,
	type TurnGroup,
	unansweredMessage,
	userStopOf,
} from "@superset/chat/core";
import type {
	AgentMessage,
	ApprovalRequest,
	BackgroundSubagentInput,
	CancelTurnInput,
	CloseSessionInput,
	ControlGoalInput,
	Cursor,
	DiscoverSessionsResult,
	DurableEvent,
	GetItemsInput,
	GetSessionInput,
	GetTurnChangesInput,
	PromptInput,
	QueuedPromptInput,
	RespondToApprovalInput,
	RespondToUsageLimitInput,
	ResumeQueueInput,
	SetConfigOptionInput,
	SetModeInput,
	SideChat,
	SteerSubagentInput,
	StopBackgroundTaskInput,
	Turn,
	UserMessage,
} from "@superset/chat/protocol";
import {
	AGENT_DEFAULT_MODE,
	backgroundSubagentInputSchema,
	cancelTurnInputSchema,
	closeSessionInputSchema,
	controlGoalInputSchema,
	createSessionInputSchema,
	discoverSessionsInputSchema,
	forkSessionInputSchema,
	getItemBodiesInputSchema,
	getItemsInputSchema,
	getOutlineInputSchema,
	getSessionInputSchema,
	getTurnChangesInputSchema,
	listSessionsInputSchema,
	promptInputSchema,
	queuedPromptInputSchema,
	respondToApprovalInputSchema,
	respondToUsageLimitInputSchema,
	resumeQueueInputSchema,
	rewindSessionInputSchema,
	sessionActivityStatus,
	sessionFailureKind,
	sessionNotRunningMessage,
	setConfigOptionInputSchema,
	setModeInputSchema,
	steerSubagentInputSchema,
	stopBackgroundTaskInputSchema,
	type UndoTurnFilesInput,
	type UpdateQueuedPromptInput,
	type UserContent,
	undoTurnFilesInputSchema,
	updateQueuedPromptInputSchema,
} from "@superset/chat/protocol";
import { z } from "zod";
import type {
	ChatCheckpoints,
	TurnAnchors,
	TurnChanges,
	TurnUndoResult,
} from "../../checkpoints";
import type { ChatDb, ChatSessionRow } from "../../db";
import type { ChatJournal } from "../../journal";
import type { ChatSessionStore } from "../../projection";
import type { ChatResetReason, PageResult } from "../../replay";
import { foldSince, latestSeq, readPage } from "../../replay";
import type { SelectionMemory } from "../../selections";
import type {
	CarriedSession,
	LiveSessionRegistry,
	PromptResult,
	QueueState,
	UnfinishedSession,
} from "../../sessions";
import { replayKey } from "../../sessions";
import { SubagentItems } from "../../stream";

export const createSessionCommandSchema = createSessionInputSchema
	.omit({ workspaceId: true })
	.extend({
		scopeId: z.string().min(1),
		cwd: z.string().min(1),
		/** Opened by a person, who can answer an approval, so the remembered mode is safe to start in. */
		interactive: z.boolean().optional(),
		/** `null` launches on the default account and inherits no config from another chat. */
		agentConfigId: z.string().min(1).nullable().optional(),
		/** Taken when free; a taken id is never overwritten, the session gets a fresh one. */
		sessionId: z.string().uuid().optional(),
		resume: z
			.object({
				harnessSessionId: z.string().min(1),
				quiet: z.boolean().optional(),
				stageReplacement: z.boolean().optional(),
				replacesSessionId: z.string().min(1).optional(),
			})
			.optional(),
		fork: z
			.object({
				harnessSessionId: z.string().min(1),
				cut: z.object({ upToMessageId: z.string().min(1) }).optional(),
				quiet: z.boolean().optional(),
			})
			.optional(),
	});
export type CreateSessionCommandInput = z.input<
	typeof createSessionCommandSchema
>;

export const forkSessionCommandSchema = forkSessionInputSchema.extend({
	cwd: z.string().min(1),
});
export type ForkSessionCommandInput = z.input<typeof forkSessionCommandSchema>;

export const rewindSessionCommandSchema = rewindSessionInputSchema.extend({
	cwd: z.string().min(1),
});
export type RewindSessionCommandInput = z.input<
	typeof rewindSessionCommandSchema
>;

function lastAgentMessageId(events: DurableEvent[]): string | null {
	for (let i = events.length - 1; i >= 0; i--) {
		const event = events[i];
		if (
			event?.type !== "item" ||
			event.item.kind !== "agent_message" ||
			event.item.parentItemId
		)
			continue;
		const id = (event.item as AgentMessage).agentMessageId;
		if (id) return id;
	}
	return null;
}

/**
 * The finished turns and items shown before `itemId`, or null when it is not
 * there. `midTurn` is set when `itemId` was sent into a turn already running.
 */
function transcriptBefore(
	snapshot: SessionSnapshot,
	itemId: string,
	harness: string,
): { events: DurableEvent[]; midTurn: boolean } | null {
	const events: DurableEvent[] = [];
	for (const group of deriveTimeline(snapshot, { harness })) {
		const items = group.entries.flatMap((entry) =>
			entry.kind === "tool_run" ? entry.items : [entry.item],
		);
		const index = items.findIndex((item) => item.id === itemId);
		const kept = (index === -1 ? items : items.slice(0, index)).filter(
			(item) =>
				item.kind !== "approval_request" ||
				(item as ApprovalRequest).status !== "pending",
		);
		if (kept.length > 0) {
			if (group.turn) events.push({ type: "turn", turn: group.turn });
			for (const item of kept) {
				events.push({ type: "item", item, turnId: group.turnId });
			}
		}
		if (index !== -1) return { events, midTurn: index > 0 };
	}
	return null;
}

/** Rows whose title contains `query`, case-insensitively; all rows without one. */
export function sessionsTitled<Row extends { title: string | null }>(
	rows: readonly Row[],
	query: string | undefined,
): readonly Row[] {
	const needle = query?.trim().toLowerCase();
	return needle
		? rows.filter((row) => row.title?.toLowerCase().includes(needle))
		: rows;
}

function savedQueue(snapshot: SessionSnapshot): CarriedSession["queued"] {
	return deriveQueuedPrompts(snapshot)
		.sort((a, b) => a.startedAtMs - b.startedAtMs)
		.filter((item) => !isContinuePrompt(item.content))
		.flatMap((item) => {
			const stored = snapshot.items.get(item.id);
			return stored ? [{ item, turnId: stored.turnId }] : [];
		});
}

function carriedFrom(
	snapshot: SessionSnapshot,
	harness: string,
): CarriedSession {
	const canceledToolIds = new Set<string>();
	const hiddenStopKeys = new Set<string>();
	for (const { item } of snapshot.items.values()) {
		if (item.kind === "tool_call" && item.status === "canceled") {
			canceledToolIds.add(item.id);
			continue;
		}
		if (
			item.kind === "user_message" &&
			(item as UserMessage).discarded &&
			userStopOf(item, harness)
		)
			hiddenStopKeys.add(replayKey(item.id));
	}
	const last = deriveTimeline(snapshot).at(-1);
	const turn = failedLastTurn(last);
	return {
		turn,
		unanswered: sessionFailureKind(turn?.error)
			? unansweredMessage(last)
			: undefined,
		canceledToolIds,
		hiddenStopKeys,
		queued: savedQueue(snapshot),
	};
}

/** A turn that ended without the user asking stays visible in the session that replaces it. */
function failedLastTurn(group?: TurnGroup): Turn | null {
	const last = group?.turn;
	if (last?.status === "failed") return last;
	return last?.status === "interrupted" && last.error?.kind === "host_stopped"
		? last
		: null;
}

export const listSessionsCommandSchema = listSessionsInputSchema
	.omit({ workspaceId: true })
	.extend({ scopeId: z.string().min(1).optional() });
export type ListSessionsCommandInput = z.input<
	typeof listSessionsCommandSchema
>;

export const discoverSessionsCommandSchema = discoverSessionsInputSchema
	.omit({ workspaceId: true })
	.extend({
		scopeId: z.string().min(1),
		cwd: z.string().min(1),
	});
export type DiscoverSessionsCommandInput = z.input<
	typeof discoverSessionsCommandSchema
>;

/** `modeId` is the mode a side chat started in. */
export type ForkSessionResult = CreateSessionResult & { modeId?: string };

export type CreateSessionResult = {
	sessionId: string;
	epoch: string;
};

export type GetSessionResult = {
	session: ChatSessionRow | null;
	cursor: Cursor | null;
	/**
	 * Whether a harness process is still behind this session. The stored row
	 * outlives the process — after a host restart it still reads "idle" — so a
	 * caller that wants to prompt has to ask this, not the status.
	 */
	live: boolean;
	/** For a dead session, why it died, when the journal says. */
	lastError?: string;
};

export type ResumeSessionInput = Omit<
	UnfinishedSession,
	"sessionId" | "interrupted"
> & {
	cwd: string;
	/** The cut-off session this one continues, whose ending it carries over. */
	replacesSessionId?: string;
	/** The chat this one continues; its agent config is launched again. */
	sourceSessionId?: string;
};

/** A chat whose journal is already here (imported from another host) brought back to life. */
export type ContinueSessionInput = {
	sessionId: string;
	cwd: string;
	harnessSessionId: string;
	agentConfigId?: string;
	terminalId?: string;
};

type ResumedChat = {
	terminalId: string;
	sessionId: string;
	harness: string;
	harnessSessionId: string;
	pending: Pick<ResumeSessionInput, "prompts" | "pausedPrompts"> | null;
};

export type GetQueueResult = QueueState & { live: boolean };

export type ChatSessionListEntry = ChatSessionRow & {
	live: boolean;
	terminalId: string | null;
};

export type ChatCommands = {
	createSession(input: CreateSessionCommandInput): CreateSessionResult;
	resumeSession(input: ResumeSessionInput): CreateSessionResult;
	continueSession(input: ContinueSessionInput): CreateSessionResult;
	recoverTurn(
		input: Pick<PromptInput, "sessionId" | "commandId" | "content"> & {
			workspaceId: string;
			cwd: string;
			cursor: Cursor;
		},
	): Promise<string | null>;
	prompt(input: PromptInput): PromptResult;
	removeQueuedPrompt(input: QueuedPromptInput): void;
	steerQueuedPrompt(input: QueuedPromptInput): void;
	updateQueuedPrompt(input: UpdateQueuedPromptInput): void;
	resumeQueue(input: ResumeQueueInput): void;
	respondToUsageLimit(input: RespondToUsageLimitInput): void;
	cancelTurn(input: CancelTurnInput): void;
	stopBackgroundTask(input: StopBackgroundTaskInput): Promise<boolean>;
	controlGoal(input: ControlGoalInput): Promise<boolean>;
	steerSubagent(input: SteerSubagentInput): Promise<boolean>;
	backgroundSubagent(input: BackgroundSubagentInput): Promise<boolean>;
	respondToApproval(input: RespondToApprovalInput): void;
	setMode(input: SetModeInput): void;
	setConfigOption(input: SetConfigOptionInput): void | Promise<void>;
	closeSession(input: CloseSessionInput): Promise<void>;
	closeScope(scopeId: string): Promise<void>;
	canRelaunchSession(sessionId: string): boolean;
	relaunchSession(sessionId: string, accountKey?: string): Promise<boolean>;
	forkSession(
		input: ForkSessionCommandInput,
	): Promise<ForkSessionResult | null>;
	rewindSession(input: RewindSessionCommandInput): Promise<CreateSessionResult>;
	getSession(input: GetSessionInput): GetSessionResult;
	getTurnChanges(
		input: GetTurnChangesInput & { cwd: string },
	): Promise<TurnChanges | null>;
	undoTurnFiles(
		input: UndoTurnFilesInput & { cwd: string },
	): Promise<TurnUndoResult>;
	getQueue(input: GetSessionInput): GetQueueResult;
	listSessions(input: ListSessionsCommandInput): ChatSessionListEntry[];
	discoverSessions(
		input: DiscoverSessionsCommandInput,
	): Promise<DiscoverSessionsResult>;
	getItems(input: z.input<typeof getItemsInputSchema>): PageResult;
	getOutline(input: z.input<typeof getOutlineInputSchema>): OutlineResult;
	getItemBodies(
		input: z.input<typeof getItemBodiesInputSchema>,
	): ItemBodiesResult;
};

export type OutlineResult =
	| { ok: true; outline: SessionOutline }
	| { ok: false; reset: ChatResetReason };

export type ItemBodiesResult =
	| { ok: true; items: StoredItem[] }
	| { ok: false; reset: ChatResetReason };

export type CommandsOptions = {
	onSessionClosed?: (sessionId: string) => void;
	journal: ChatJournal;
	db: ChatDb;
	sessions: ChatSessionStore;
	live: LiveSessionRegistry;
	checkpoints?: ChatCheckpoints;
	dedupe: { run<T>(commandId: string, execute: () => T): T };
	mintSessionId?: () => string;
	subagentItems?: SubagentItems;
	selections?: SelectionMemory;
};

const MAX_CACHED_REPLAY_EVENTS = 20_000;

function explicitSelections(input: ChatSelections): ChatSelections {
	return {
		...(input.modelId ? { modelId: input.modelId } : {}),
		...(input.effortId ? { effortId: input.effortId } : {}),
		...(input.modeId ? { modeId: input.modeId } : {}),
		...(input.fast ? { fast: input.fast } : {}),
	};
}

export function createCommands(options: CommandsOptions): ChatCommands {
	// A pick that settles after a newer one from the same chat has been saved is stale.
	let lastPick = 0;
	const savedPicks = new Map<string, number>();
	const pickOrder = () => ++lastPick;
	const rememberTaken = (
		live: { sessionId: string; harness: string },
		category: SelectionCategory,
		value: string,
		order: number,
	) => {
		if (
			category === "mode" &&
			(value === AGENT_DEFAULT_MODE || !isStartingMode(value))
		) {
			return;
		}
		const key = `${live.sessionId}:${category}`;
		if ((savedPicks.get(key) ?? 0) > order) return;
		savedPicks.set(key, order);
		options.selections?.remember(live.harness, category, value);
	};
	const turnAnchors = (
		sessionId: string,
		anchorItemIds: string[] | undefined,
	): TurnAnchors => {
		const harnessSessionId =
			options.sessions.get(sessionId)?.harnessSessionId ?? undefined;
		return harnessSessionId && anchorItemIds
			? { harnessSessionId, anchorItemIds }
			: {};
	};

	const mintSessionId = options.mintSessionId ?? randomUUID;
	const subagentItems = options.subagentItems ?? new SubagentItems(options.db);

	const replays = new Map<
		string,
		{ epoch: string; seq: number; snapshot: SessionSnapshot }
	>();
	const replaySession = (
		sessionId: string,
	):
		| { ok: true; snapshot: SessionSnapshot }
		| { ok: false; reset: ChatResetReason } => {
		const session = options.sessions.get(sessionId);
		if (!session) return { ok: false, reset: "session_not_found" };
		const seq = latestSeq(options.db, sessionId, session.epoch);
		const cached = replays.get(sessionId);
		const base =
			cached && cached.epoch === session.epoch && cached.seq <= seq
				? cached
				: null;
		if (base && base.seq === seq) {
			return { ok: true, snapshot: base.snapshot };
		}
		const replay = foldSince(
			options.db,
			sessionId,
			{ epoch: session.epoch, seq: base?.seq ?? 0 },
			(envelopes) => reduceMany(base?.snapshot ?? emptySnapshot(), envelopes),
		);
		if (!replay.ok) return replay;
		const snapshot = replay.value;
		replays.delete(sessionId);
		replays.set(sessionId, {
			epoch: session.epoch,
			seq: snapshot.cursor?.seq ?? base?.seq ?? 0,
			snapshot,
		});
		let cachedEvents = 0;
		for (const entry of replays.values()) cachedEvents += entry.seq;
		for (const [key, entry] of replays) {
			if (cachedEvents <= MAX_CACHED_REPLAY_EVENTS || key === sessionId) break;
			replays.delete(key);
			cachedEvents -= entry.seq;
		}
		if (cachedEvents > MAX_CACHED_REPLAY_EVENTS) replays.delete(sessionId);
		return { ok: true, snapshot };
	};

	/** A source chat on the default account passes `null`, so no other chat's config is inherited. */
	const sourceAgentConfig = (
		sourceSessionId: string | undefined,
	): { agentConfigId?: string | null } => {
		const source = sourceSessionId
			? options.sessions.get(sourceSessionId)
			: null;
		return source ? { agentConfigId: source.agentConfigId ?? null } : {};
	};
	const runsConfig = (
		sessionId: string,
		agentConfigId: string | null | undefined,
	): boolean =>
		agentConfigId === undefined ||
		(options.sessions.get(sessionId)?.agentConfigId ?? null) === agentConfigId;
	const running = (sessionId: string): boolean => {
		const live = options.live.get(sessionId);
		return live !== null && live.state.status !== "dead";
	};
	const stagedRecoveries = new Map<
		string,
		{ source: ChatSessionRow; launchId: string; commandId: string }
	>();
	const recoveringSource = (id: string) =>
		[...stagedRecoveries.values()].some(
			({ source }) => source.sessionId === id,
		);
	const recoveringConversation = (
		scopeId: string,
		harness: string,
		nativeId: string,
	) =>
		[...stagedRecoveries.values()].some(
			({ source }) =>
				source.scopeId === scopeId &&
				source.harness === harness &&
				source.harnessSessionId === nativeId,
		);
	const relaunchable = (sessionId: string) => {
		const live = options.live.get(sessionId);
		if (
			!live ||
			stagedRecoveries.has(sessionId) ||
			recoveringSource(sessionId) ||
			!options.sessions.get(sessionId)
		)
			return null;
		const { status, harnessSessionId, backgroundTasks, usageLimit } =
			live.state;
		if (status === "dead" || status === "starting") return null;
		if (
			!harnessSessionId ||
			!live.cwd ||
			recoveringConversation(live.scopeId, live.harness, harnessSessionId)
		)
			return null;
		if (live.busy || (backgroundTasks?.length ?? 0) > 0) return null;
		if (live.queuedCount > 0 && !usageLimit) return null;
		return { live, cwd: live.cwd, harnessSessionId, limited: !!usageLimit };
	};
	const heldForRelaunch = new Map<
		string,
		{ prompts: UserContent[][]; shutdown: Promise<void>; accountKey?: string }
	>();
	const promptHeldForRelaunch = (sessionId: string): void => {
		const held = heldForRelaunch.get(sessionId);
		if (!held) return;
		if (!held.prompts.length) {
			heldForRelaunch.delete(sessionId);
			return;
		}
		const successor = options.live.require(sessionId);
		successor.deferPromptsUntil(held.shutdown);
		successor.promptOnceStarted(held.prompts, [], () => {
			if (heldForRelaunch.get(sessionId) === held)
				heldForRelaunch.delete(sessionId);
		});
	};
	const openOnAgentSession = (
		input: Pick<
			z.output<typeof createSessionCommandSchema>,
			"scopeId" | "harness" | "resume"
		>,
	): ChatSessionRow[] => {
		const harnessSessionId = input.resume?.harnessSessionId;
		if (!harnessSessionId) return [];
		return options.sessions
			.listByScope(input.scopeId)
			.filter(
				(row) =>
					!row.closedAt &&
					row.harness === input.harness &&
					row.harnessSessionId === harnessSessionId,
			);
	};

	const disposeClosedChat = async (sessionId: string): Promise<void> => {
		const wasLive = options.live.get(sessionId) !== null;
		replays.delete(sessionId);
		heldForRelaunch.delete(sessionId);
		subagentItems.forget(sessionId);
		for (const category of SELECTION_CATEGORIES) {
			savedPicks.delete(`${sessionId}:${category}`);
		}
		try {
			await options.live.dispose(sessionId);
		} finally {
			if (wasLive) options.journal.announce(sessionId);
			options.onSessionClosed?.(sessionId);
		}
	};

	const closeChat = async (
		sessionId: string,
		{ userClosed = false } = {},
	): Promise<void> => {
		options.sessions.markClosed(sessionId, { byUser: userClosed });
		await disposeClosedChat(sessionId);
	};

	const discardFailedStart = async (sessionId: string): Promise<void> => {
		await closeChat(sessionId).catch(() => undefined);
		options.journal.discard(sessionId);
	};

	const retireStopped = (
		sharing: readonly ChatSessionRow[],
		keptSessionId: string,
	): void => {
		for (const row of sharing) {
			if (row.sessionId === keptSessionId || running(row.sessionId)) continue;
			void closeChat(row.sessionId).catch((error: unknown) =>
				console.warn(
					`[chat-runtime] could not close ${row.sessionId}, which ${keptSessionId} now resumes`,
					error,
				),
			);
		}
	};

	const resumedByTerminal = new Map<string, ResumedChat>();
	const resumedFor = (
		input: z.output<typeof createSessionCommandSchema>,
	): ResumedChat | null => {
		if (!input.terminalId || !input.resume) return null;
		const resumed = resumedByTerminal.get(input.terminalId);
		if (
			!resumed ||
			resumed.harness !== input.harness ||
			resumed.harnessSessionId !== input.resume.harnessSessionId
		) {
			return null;
		}
		return resumed;
	};
	const handOff = (resumed: ResumedChat): CreateSessionResult | null => {
		const row = options.sessions.get(resumed.sessionId);
		const live = options.live.get(resumed.sessionId);
		if (!row || !live || live.state.status === "dead") return null;
		if (!resumed.pending) resumedByTerminal.delete(resumed.terminalId);
		return { sessionId: resumed.sessionId, epoch: row.epoch };
	};
	const sendPending = (resumed: ResumedChat, sessionId: string): void => {
		const pending = resumed.pending;
		if (!pending) {
			resumedByTerminal.delete(resumed.terminalId);
			return;
		}
		resumed.sessionId = sessionId;
		options.live
			.require(sessionId)
			.promptOnceStarted(pending.prompts, pending.pausedPrompts, () => {
				resumed.pending = null;
			});
	};

	const lastErrorNotice = (sessionId: string): string | null => {
		const replay = replaySession(sessionId);
		if (!replay.ok) return null;
		let latest: { at: number; text: string } | null = null;
		for (const { item } of replay.snapshot.items.values()) {
			if (item.kind !== "notice") continue;
			const notice = item as { noticeKind?: string; text?: string };
			if (notice.noticeKind !== "error" || !notice.text) continue;
			if (!latest || item.startedAtMs >= latest.at) {
				latest = { at: item.startedAtMs, text: notice.text };
			}
		}
		return latest?.text ?? null;
	};

	const listSessions = (
		input: ListSessionsCommandInput,
	): ChatSessionListEntry[] => {
		const parsed = listSessionsCommandSchema.parse(input);
		const rows = parsed.scopeId
			? options.sessions.listByScope(parsed.scopeId)
			: options.sessions.list();
		const visible = stagedRecoveries.size
			? rows.filter(
					(row) => !row.closedAt || !stagedRecoveries.has(row.sessionId),
				)
			: rows;
		return sessionsTitled(visible, parsed.query)
			.slice(0, parsed.limit)
			.map((row) => {
				const live = options.live.get(row.sessionId);
				return {
					...row,
					status:
						live && row.status === "awaiting_input"
							? sessionActivityStatus(live.state)
							: row.status,
					live: live !== null,
					terminalId: live?.terminalId ?? null,
				};
			});
	};

	/**
	 * A resumed chat keeps the agent config it ran under, so it reopens on the
	 * same account even when the caller only names the harness.
	 */
	const launchedAgentConfigId = (
		input: z.output<typeof createSessionCommandSchema>,
		replacedRow: ChatSessionRow | null,
	): string | null => {
		if (input.agentConfigId !== undefined) return input.agentConfigId;
		if (!input.resume) return null;
		if (
			replacedRow?.scopeId === input.scopeId &&
			replacedRow.harness === input.harness &&
			replacedRow.harnessSessionId === input.resume.harnessSessionId
		)
			return replacedRow.agentConfigId ?? null;
		return (
			options.sessions.findByHarnessSession(
				input.scopeId,
				input.harness,
				input.resume.harnessSessionId,
			)?.agentConfigId ?? null
		);
	};

	const withCopied = (sideChat: SideChat, sessionId: string): SideChat => {
		const replay = replaySession(sessionId);
		const copied = replay.ok ? promptCount(deriveTimeline(replay.snapshot)) : 0;
		return copied > 0 ? { ...sideChat, copiedPrompts: copied } : sideChat;
	};

	/** A conversation that was opened as a side chat is one each time it is resumed. */
	const sideChatOf = (
		input: z.output<typeof createSessionCommandSchema>,
		replacedRow: ChatSessionRow | null,
	): SideChat | null =>
		input.sideChat ??
		(input.resume
			? (options.sessions.findByHarnessSession(
					input.scopeId,
					input.harness,
					input.resume.harnessSessionId,
				)?.sideChat ??
				(replacedRow?.scopeId === input.scopeId ? replacedRow.sideChat : null))
			: null);

	/** A chat resumed in place of another takes over the tab that showed it. */
	const inheritedTerminalId = (
		input: z.output<typeof createSessionCommandSchema>,
		replacedRow: ChatSessionRow | null,
	): string | null =>
		replacedRow?.scopeId === input.scopeId && !replacedRow.closedByUser
			? (replacedRow.launchTerminalId ?? null)
			: null;

	/**
	 * A chat whose agent only stopped, with nothing a replacement would carry
	 * over, continues under its own id and title instead of being replaced.
	 */
	const stoppedAsItWas = (
		input: z.output<typeof createSessionCommandSchema>,
		row: ChatSessionRow,
		selections: ChatSelections,
	): boolean => {
		if (
			row.closedByUser ||
			row.harness !== input.harness ||
			row.harnessSessionId !== input.resume?.harnessSessionId ||
			running(row.sessionId) ||
			launchedAgentConfigId(input, row) !== (row.agentConfigId ?? null)
		)
			return false;
		const asked = explicitSelections(input);
		if (
			(Object.keys(asked) as (keyof ChatSelections)[]).some(
				(key) => asked[key] !== selections[key],
			)
		)
			return false;
		const replay = replaySession(row.sessionId);
		if (!replay.ok) return false;
		const carried = carriedFrom(replay.snapshot, input.harness);
		return carried.turn === null && carried.queued.length === 0;
	};

	const commands: ChatCommands = {
		createSession(input) {
			const parsed = createSessionCommandSchema.parse(input);
			return options.dedupe.run(`createSession:${parsed.commandId}`, () => {
				const launched =
					parsed.reuseLaunchChat && parsed.terminalId && !parsed.resume
						? options.sessions.findByLaunchTerminal(
								parsed.scopeId,
								parsed.terminalId,
							)
						: null;
				if (launched && running(launched.sessionId))
					return { sessionId: launched.sessionId, epoch: launched.epoch };
				if (
					parsed.reuseLaunchChat &&
					parsed.terminalId &&
					!parsed.resume &&
					[...stagedRecoveries.values()].some(
						({ source, launchId }) =>
							source.scopeId === parsed.scopeId &&
							launchId === parsed.terminalId,
					)
				)
					throw new Error("Chat recovery in progress");
				if (launched?.harnessSessionId)
					return commands.continueSession({
						sessionId: launched.sessionId,
						cwd: parsed.cwd,
						harnessSessionId: launched.harnessSessionId,
						agentConfigId: launched.agentConfigId ?? undefined,
						terminalId: parsed.terminalId,
					});
				const staged = parsed.resume?.stageReplacement;
				const pending = staged ? null : resumedFor(parsed);
				// Recovery prompts stay with the account they were queued under.
				const resumed =
					pending && runsConfig(pending.sessionId, parsed.agentConfigId)
						? pending
						: null;
				const handedOff = resumed && handOff(resumed);
				if (handedOff) return handedOff;
				const sharing = openOnAgentSession(parsed).filter(
					(row) =>
						!staged || row.sessionId !== parsed.resume?.replacesSessionId,
				);
				const alreadyRunning = sharing.find(
					(row) =>
						running(row.sessionId) &&
						runsConfig(row.sessionId, parsed.agentConfigId),
				);
				if (alreadyRunning) {
					if (resumed) sendPending(resumed, alreadyRunning.sessionId);
					retireStopped(sharing, alreadyRunning.sessionId);
					return {
						sessionId: alreadyRunning.sessionId,
						epoch: alreadyRunning.epoch,
					};
				}
				if (!options.live.supports(parsed.harness)) {
					throw new Error(`unknown harness ${parsed.harness}`);
				}
				if (
					parsed.resume &&
					!staged &&
					recoveringConversation(
						parsed.scopeId,
						parsed.harness,
						parsed.resume.harnessSessionId,
					)
				)
					throw new Error("Chat recovery in progress");
				const replaced = parsed.resume?.replacesSessionId;
				const replacedRow = replaced ? options.sessions.get(replaced) : null;
				const replay =
					replaced && replacedRow?.scopeId === parsed.scopeId
						? replaySession(replaced)
						: null;
				const continued =
					replay?.ok && replacedRow?.harness === parsed.harness
						? sessionSelections(replay.snapshot.session)
						: null;
				const harnessSessionId = parsed.resume?.harnessSessionId;
				if (
					replaced &&
					replacedRow &&
					harnessSessionId &&
					continued &&
					!resumed &&
					!staged &&
					stoppedAsItWas(parsed, replacedRow, continued)
				) {
					const kept = commands.continueSession({
						sessionId: replaced,
						cwd: parsed.cwd,
						harnessSessionId,
						agentConfigId: replacedRow.agentConfigId ?? undefined,
						terminalId:
							parsed.terminalId ??
							inheritedTerminalId(parsed, replacedRow) ??
							undefined,
					});
					retireStopped(sharing, replaced);
					return kept;
				}
				const { modeId: rememberedModeId, ...remembered } =
					options.selections?.get(parsed.harness) ?? {};
				const selections: ChatSelections = {
					...(parsed.resume || parsed.fork ? {} : remembered),
					...(parsed.interactive && !continued && rememberedModeId
						? { modeId: rememberedModeId }
						: {}),
					...continued,
					...explicitSelections(parsed),
				};
				if (!selections.modeId && parsed.fallbackModeId) {
					selections.modeId = parsed.fallbackModeId;
				}
				const sideChat = sideChatOf(parsed, replacedRow);
				// Never the remembered mode, which can have more access than the side chat had.
				if (sideChat)
					selections.modeId =
						parsed.modeId ?? continued?.modeId ?? sideChat.modeId;
				const agentConfigId = launchedAgentConfigId(parsed, replacedRow);
				const source =
					replay?.ok &&
					replacedRow?.harness === parsed.harness &&
					(replacedRow.agentConfigId ?? null) === agentConfigId
						? carriedFrom(replay.snapshot, parsed.harness)
						: null;
				const sameConversation =
					replacedRow?.harnessSessionId === harnessSessionId;
				const carried =
					sameConversation ||
					(!replacedRow?.harnessSessionId &&
						!sessionFailureKind(source?.turn?.error))
						? source
						: null;
				const terminalId =
					parsed.terminalId ?? inheritedTerminalId(parsed, replacedRow);
				const sessionId =
					parsed.sessionId && !options.sessions.get(parsed.sessionId)
						? parsed.sessionId
						: mintSessionId();
				const recovery = stagedRecoveries.get(sessionId);
				const opened = options.journal.open({
					sessionId,
					scopeId: parsed.scopeId,
					harness: parsed.harness,
					agentConfigId,
					harnessSessionId: parsed.resume?.harnessSessionId,
					...(recovery
						? { closedAt: Date.now() }
						: { launchTerminalId: terminalId }),
				});
				try {
					options.live.create({
						sessionId,
						...(recovery ? { recoveryCommandId: recovery.commandId } : {}),
						scopeId: parsed.scopeId,
						harness: parsed.harness,
						...(agentConfigId ? { agentConfigId } : {}),
						cwd: parsed.cwd,
						...selections,
						resume:
							parsed.resume &&
							(staged || sessionFailureKind(carried?.turn?.error))
								? { ...parsed.resume, requireHistory: true }
								: parsed.resume,
						fork: parsed.fork,
						...(terminalId ? { terminalId } : {}),
						...(sideChat ? { sideChat } : {}),
					});
				} catch (error) {
					options.journal.discard(sessionId);
					throw error;
				}
				if (parsed.rememberSelections && !parsed.resume) {
					const live = options.live.require(sessionId);
					const picks = explicitSelections(parsed);
					const order = pickOrder();
					void live.startSelections().then((taken) => {
						for (const category of SELECTION_CATEGORIES) {
							const key = selectionKey(category);
							const value = taken?.[key];
							if (picks[key] && value)
								rememberTaken(live, category, value, order);
						}
					});
				}
				if (carried && replaced) {
					options.live.require(sessionId).carryFrom(carried, replaced);
				}
				if (resumed) sendPending(resumed, sessionId);
				retireStopped(launched ? [...sharing, launched] : sharing, sessionId);
				return { sessionId, epoch: opened.epoch };
			});
		},

		resumeSession(input) {
			const created = this.createSession({
				commandId: randomUUID(),
				scopeId: input.scopeId,
				cwd: input.cwd,
				harness: input.harness,
				...sourceAgentConfig(input.sourceSessionId),
				...explicitSelections(input),
				terminalId: input.terminalId,
				resume: {
					harnessSessionId: input.harnessSessionId,
					...(input.replacesSessionId
						? { replacesSessionId: input.replacesSessionId }
						: {}),
				},
			});
			const pending = {
				prompts: input.prompts,
				pausedPrompts: input.pausedPrompts,
			};
			if (!input.terminalId) {
				options.live
					.require(created.sessionId)
					.promptOnceStarted(pending.prompts, pending.pausedPrompts);
				return created;
			}
			const resumed: ResumedChat = {
				terminalId: input.terminalId,
				sessionId: created.sessionId,
				harness: input.harness,
				harnessSessionId: input.harnessSessionId,
				pending,
			};
			resumedByTerminal.set(input.terminalId, resumed);
			sendPending(resumed, created.sessionId);
			return created;
		},

		continueSession(input) {
			const session = options.sessions.get(input.sessionId);
			if (!session)
				throw new Error(`chat session ${input.sessionId} not found`);
			if (stagedRecoveries.has(input.sessionId))
				throw new Error("Chat recovery in progress");
			const live = options.live.get(input.sessionId);
			if (live && live.state.status !== "dead") {
				return { sessionId: input.sessionId, epoch: session.epoch };
			}
			if (
				recoveringConversation(
					session.scopeId,
					session.harness,
					input.harnessSessionId,
				)
			)
				throw new Error("Chat recovery in progress");
			if (!options.live.supports(session.harness)) {
				throw new Error(`unknown harness ${session.harness}`);
			}
			// A chat moved from another host keeps the mode and model it had there.
			const replay = replaySession(input.sessionId);
			const selections = replay.ok
				? sessionSelections(replay.snapshot.session)
				: {};
			const recovering =
				replay.ok &&
				Array.from(replay.snapshot.turns.values()).some((turn) =>
					sessionFailureKind(turn.error),
				);
			const opened = options.journal.open({
				sessionId: input.sessionId,
				scopeId: session.scopeId,
				harness: session.harness,
				harnessSessionId: input.harnessSessionId,
			});
			if (session.closedAt) options.sessions.markOpen(input.sessionId);
			// Removes the dead entry at once, so `create` can take its id.
			if (live) {
				void options.live
					.dispose(input.sessionId)
					.catch((error: unknown) =>
						console.warn(
							`[chat-runtime] could not dispose the dead agent of ${input.sessionId}`,
							error,
						),
					);
			}
			options.live.create({
				sessionId: input.sessionId,
				scopeId: session.scopeId,
				harness: session.harness,
				relaunchAccountKey: heldForRelaunch.get(input.sessionId)?.accountKey,
				...(input.agentConfigId ? { agentConfigId: input.agentConfigId } : {}),
				cwd: input.cwd,
				...selections,
				// The history is already in the journal: replaying it again would show it twice.
				resume: {
					harnessSessionId: input.harnessSessionId,
					quiet: true,
					...(recovering ? { requireHistory: true } : {}),
				},
				terminalId: input.terminalId,
				...(session.sideChat
					? {
							sideChat: session.sideChat,
							modeId: selections.modeId ?? session.sideChat.modeId,
						}
					: {}),
			});
			if (
				replay.ok &&
				recovering &&
				session.harnessSessionId === input.harnessSessionId &&
				runsConfig(input.sessionId, input.agentConfigId) &&
				!heldForRelaunch.has(input.sessionId)
			) {
				const queue = savedQueue(replay.snapshot);
				if (queue.length)
					options.live.require(input.sessionId).restoreQueue(queue);
			}
			promptHeldForRelaunch(input.sessionId);
			return { sessionId: input.sessionId, epoch: opened.epoch };
		},

		recoverTurn(input) {
			const { sessionId, commandId, cursor, workspaceId, cwd, content } = input;
			return options.dedupe.run(`recoverTurn:${commandId}`, async () => {
				const source = options.live.get(sessionId);
				const current = () => {
					const row = options.sessions.get(sessionId);
					if (
						!source ||
						options.live.get(sessionId) !== source ||
						row?.scopeId !== workspaceId ||
						row.closedAt ||
						row.epoch !== cursor.epoch ||
						options.journal.cursor(sessionId).seq !== cursor.seq
					)
						return false;
					const state = source.state;
					return (
						(state.status === "idle" || state.status === "dead") &&
						!source.busy &&
						!source.queuedCount &&
						!state.backgroundTasks?.length &&
						!state.usageLimit &&
						!state.queuePaused
					);
				};
				if (
					!source ||
					!current() ||
					recoveringSource(sessionId) ||
					stagedRecoveries.has(sessionId)
				)
					return null;
				const replay = replaySession(sessionId);
				if (
					!replay.ok ||
					!failedLastTurn(deriveTimeline(replay.snapshot).at(-1))
				)
					return null;
				const { harness, agentConfigId, terminalId } = source;
				const row = options.sessions.get(sessionId);
				if (!row) return null;
				const nativeId = row.harnessSessionId;
				if (
					nativeId &&
					(recoveringConversation(workspaceId, harness, nativeId) ||
						openOnAgentSession({
							scopeId: workspaceId,
							harness,
							resume: { harnessSessionId: nativeId },
						}).some(
							(other) =>
								other.sessionId !== sessionId && running(other.sessionId),
						))
				)
					return null;
				// A chat without a launch terminal occupies a desktop pane keyed by its own id.
				const launchId = row.launchTerminalId ?? terminalId ?? sessionId;
				const replacementId = mintSessionId();
				stagedRecoveries.set(replacementId, {
					source: row,
					launchId,
					commandId,
				});
				try {
					const created = commands.createSession({
						sessionId: replacementId,
						commandId: randomUUID(),
						scopeId: workspaceId,
						cwd,
						harness,
						agentConfigId: agentConfigId ?? null,
						terminalId: launchId,
						...sessionSelections(source.state),
						...(nativeId
							? {
									resume: {
										harnessSessionId: nativeId,
										replacesSessionId: sessionId,
										stageReplacement: true,
									},
								}
							: {}),
					});
					if (created.sessionId !== replacementId) return null;
					const next = options.live.require(replacementId);
					let attemptedPrompt = false;
					try {
						if (
							!(await next.whenStarted()) ||
							options.live.get(replacementId) !== next ||
							next.state.status !== "idle" ||
							next.busy ||
							next.queuedCount ||
							next.promptsSent ||
							next.state.backgroundTasks?.length ||
							next.state.usageLimit ||
							next.agentConfigId !== agentConfigId
						)
							return null;
						if (
							!current() ||
							(nativeId && next.state.harnessSessionId !== nativeId)
						)
							return null;
						attemptedPrompt = true;
						next.prompt(content, commandId, {
							handoff: {
								sourceSessionId: sessionId,
								launchTerminalId: launchId,
							},
						});
						return replacementId;
					} finally {
						if (
							attemptedPrompt &&
							options.sessions.get(replacementId)?.launchTerminalId === launchId
						) {
							stagedRecoveries.delete(replacementId);
							await disposeClosedChat(sessionId).catch(() => undefined);
						} else if (
							options.live.get(replacementId) === next &&
							!next.busy &&
							!next.queuedCount &&
							(attemptedPrompt || !next.promptsSent) &&
							!next.state.backgroundTasks?.length
						)
							await discardFailedStart(replacementId);
					}
				} finally {
					if (stagedRecoveries.delete(replacementId))
						options.journal.announce(replacementId);
				}
			});
		},

		prompt(input) {
			const parsed: PromptInput = promptInputSchema.parse(input);
			return options.dedupe.run(`prompt:${parsed.commandId}`, () =>
				options.live
					.require(parsed.sessionId)
					.prompt(parsed.content, parsed.clientId, {
						steerTurnId:
							parsed.steer?.expectedTurnId ?? parsed.softSteer?.expectedTurnId,
						softSteer: parsed.steer === undefined,
						snapshotWorktree: parsed.snapshotWorktree === true,
					}),
			);
		},

		removeQueuedPrompt(input) {
			const parsed: QueuedPromptInput = queuedPromptInputSchema.parse(input);
			options.dedupe.run(`removeQueuedPrompt:${parsed.commandId}`, () => {
				options.live.require(parsed.sessionId).removeQueued(parsed.itemId);
			});
		},

		steerQueuedPrompt(input) {
			const parsed: QueuedPromptInput = queuedPromptInputSchema.parse(input);
			options.dedupe.run(`steerQueuedPrompt:${parsed.commandId}`, () => {
				options.live.require(parsed.sessionId).steerQueued(parsed.itemId);
			});
		},

		updateQueuedPrompt(input) {
			const parsed: UpdateQueuedPromptInput =
				updateQueuedPromptInputSchema.parse(input);
			options.dedupe.run(`updateQueuedPrompt:${parsed.commandId}`, () => {
				options.live
					.require(parsed.sessionId)
					.updateQueued(parsed.itemId, parsed.content);
			});
		},

		resumeQueue(input) {
			const parsed: ResumeQueueInput = resumeQueueInputSchema.parse(input);
			options.dedupe.run(`resumeQueue:${parsed.commandId}`, () => {
				options.live.require(parsed.sessionId).resumeQueue();
			});
		},

		respondToUsageLimit(input) {
			const parsed: RespondToUsageLimitInput =
				respondToUsageLimitInputSchema.parse(input);
			options.dedupe.run(`respondToUsageLimit:${parsed.commandId}`, () => {
				options.live
					.require(parsed.sessionId)
					.respondToUsageLimit(parsed.action);
			});
		},

		stopBackgroundTask(input) {
			const parsed: StopBackgroundTaskInput =
				stopBackgroundTaskInputSchema.parse(input);
			return options.dedupe.run(`stopBackgroundTask:${parsed.commandId}`, () =>
				options.live
					.require(parsed.sessionId)
					.stopBackgroundTask(parsed.taskId),
			);
		},

		controlGoal(input) {
			const parsed: ControlGoalInput = controlGoalInputSchema.parse(input);
			return options.dedupe.run(`controlGoal:${parsed.commandId}`, () =>
				options.live.require(parsed.sessionId).controlGoal(parsed.action),
			);
		},

		steerSubagent(input) {
			const parsed: SteerSubagentInput = steerSubagentInputSchema.parse(input);
			return options.dedupe.run(`steerSubagent:${parsed.commandId}`, () =>
				options.live
					.require(parsed.sessionId)
					.steerSubagent(parsed.taskId, parsed.content),
			);
		},

		backgroundSubagent(input) {
			const parsed: BackgroundSubagentInput =
				backgroundSubagentInputSchema.parse(input);
			return options.dedupe.run(`backgroundSubagent:${parsed.commandId}`, () =>
				options.live
					.require(parsed.sessionId)
					.backgroundSubagent(parsed.taskId),
			);
		},

		cancelTurn(input) {
			const parsed: CancelTurnInput = cancelTurnInputSchema.parse(input);
			options.dedupe.run(`cancelTurn:${parsed.commandId}`, () => {
				options.live
					.require(parsed.sessionId)
					.cancelTurn(parsed.turnId, parsed.pauseQueue);
			});
		},

		respondToApproval(input) {
			const parsed: RespondToApprovalInput =
				respondToApprovalInputSchema.parse(input);
			options.dedupe.run(`respondToApproval:${parsed.commandId}`, () => {
				options.live
					.require(parsed.sessionId)
					.respondToApproval(parsed.approvalId, parsed.decision);
			});
		},

		setMode(input) {
			const parsed: SetModeInput = setModeInputSchema.parse(input);
			options.dedupe.run(`setMode:${parsed.commandId}`, () => {
				const live = options.live.require(parsed.sessionId);
				const order = pickOrder();
				void live.setMode(parsed.modeId).then((accepted) => {
					if (accepted) rememberTaken(live, "mode", parsed.modeId, order);
				});
			});
		},

		setConfigOption(input) {
			const parsed: SetConfigOptionInput =
				setConfigOptionInputSchema.parse(input);
			return options.dedupe.run(`setConfigOption:${parsed.commandId}`, () => {
				const live = options.live.require(parsed.sessionId);
				const option = live.state.configOptions?.find(
					(entry) => entry.id === parsed.configId,
				);
				const category = option ? selectionCategoryOf(option) : undefined;
				const taken = live.setConfigOption(parsed.configId, parsed.value);
				if (category) {
					const order = pickOrder();
					void taken.then((accepted) => {
						if (accepted) rememberTaken(live, category, parsed.value, order);
					});
				}
				if (!parsed.confirm) return;
				return taken.then((accepted) => {
					if (accepted === false) {
						throw new Error("the agent did not take that setting");
					}
				});
			});
		},

		/**
		 * The new chat's own agent copies the source's session and opens the
		 * copy. Null when the harness cannot fork, or has no mode for a
		 * side chat — the caller shows the conversation it already has rather than a dead one.
		 */
		async forkSession(input) {
			const parsed = forkSessionCommandSchema.parse(input);
			return options.dedupe.run(`forkSession:${parsed.commandId}`, async () => {
				const live = options.live.require(parsed.sessionId);
				const source = options.sessions.get(parsed.sessionId);
				if (!source) return null;
				if (parsed.harness && parsed.harness !== source.harness) return null;
				const forkFrom = await live.forkSource();
				if (!forkFrom) return null;
				const modeId =
					parsed.sideChat && askOnlyModeId(live.state.availableModes);
				if (parsed.sideChat && !modeId) return null;
				const sideChat = modeId ? { ...parsed.sideChat, modeId } : undefined;
				const created = this.createSession({
					commandId: randomUUID(),
					scopeId: source.scopeId,
					cwd: parsed.cwd,
					harness: source.harness,
					...sessionSelections(live.state),
					...(sideChat ? { sideChat, modeId: sideChat.modeId } : {}),
					...(source.agentConfigId
						? { agentConfigId: source.agentConfigId }
						: {}),
					fork: { harnessSessionId: forkFrom },
					...(parsed.terminalId ? { terminalId: parsed.terminalId } : {}),
				});
				const copy = options.live.get(created.sessionId);
				if (await copy?.whenStarted()) {
					copy?.settleCopiedItems();
					if (!modeId) return created;
					const taken = await copy?.startSelections();
					if (taken?.modeId === modeId) {
						if (copy && sideChat)
							copy.setSideChat(withCopied(sideChat, created.sessionId));
						return { ...created, modeId };
					}
				}
				await discardFailedStart(created.sessionId);
				throw new Error("Could not branch this conversation");
			});
		},

		/**
		 * A rewind continues in a new session with the transcript before the
		 * chosen message copied in, so the chat reads the same. An agent that can
		 * fork at a message resumes its own history cut there; any other is told
		 * that conversation in a hidden part of the edited prompt.
		 */
		async rewindSession(input) {
			const parsed = rewindSessionCommandSchema.parse(input);
			return options.dedupe.run(
				`rewindSession:${parsed.commandId}`,
				async () => {
					const source = options.sessions.get(parsed.sessionId);
					const replay = replaySession(parsed.sessionId);
					if (!source || !replay.ok) {
						throw new Error(sessionNotRunningMessage(parsed.sessionId));
					}
					const before = transcriptBefore(
						replay.snapshot,
						parsed.itemId,
						source.harness,
					);
					if (!before) {
						throw new Error(
							`message ${parsed.itemId} is not in chat session ${parsed.sessionId}`,
						);
					}
					const sourceLive = options.live.get(parsed.sessionId);
					// Some agents fork a whole turn, so a cut inside one would keep what came after it.
					const cutAt = before.midTurn
						? null
						: lastAgentMessageId(before.events);
					const cut = cutAt ? { upToMessageId: cutAt } : null;
					const forkFrom =
						cut && sourceLive ? await sourceLive.forkSource(cut) : null;
					const open = (commandId: string, forked: boolean) =>
						this.createSession({
							commandId,
							scopeId: source.scopeId,
							cwd: parsed.cwd,
							harness: source.harness,
							...(source.agentConfigId
								? { agentConfigId: source.agentConfigId }
								: {}),
							...sessionSelections(
								sourceLive?.state ?? replay.snapshot.session,
							),
							...explicitSelections(parsed),
							...(source.sideChat ? { sideChat: source.sideChat } : {}),
							terminalId: sourceLive?.terminalId,
							...(cut && forkFrom && forked
								? { fork: { harnessSessionId: forkFrom, cut, quiet: true } }
								: {}),
						});
					let forked = forkFrom !== null;
					let created = open(randomUUID(), forked);
					const attempt = forked ? options.live.get(created.sessionId) : null;
					if (attempt && !(await attempt.whenStarted())) {
						if (options.live.get(created.sessionId) !== attempt) {
							throw new Error(sessionNotRunningMessage(created.sessionId));
						}
						console.warn(
							"[chat-runtime] could not fork the agent at the rewind point",
						);
						await discardFailedStart(created.sessionId);
						forked = false;
						created = open(randomUUID(), false);
					}
					try {
						const live = options.live.require(created.sessionId);
						live.seed(before.events);
						const { sideChat } = live.state;
						if (sideChat?.copiedPrompts) {
							const kept = withCopied(sideChat, created.sessionId);
							live.setSideChat({
								...sideChat,
								copiedPrompts:
									Math.min(sideChat.copiedPrompts, kept.copiedPrompts ?? 0) ||
									undefined,
							});
						}
						live.prompt(
							[
								...(parsed.handoffPrompt && !forked
									? [
											{
												type: "text" as const,
												text: parsed.handoffPrompt,
												hidden: true,
											},
										]
									: []),
								{ type: "text", text: parsed.prompt },
							],
							`rewind-${parsed.commandId}`,
							{ snapshotWorktree: parsed.snapshotWorktree === true },
						);
					} catch (error) {
						await this.closeSession({ sessionId: created.sessionId }).catch(
							() => undefined,
						);
						throw error;
					}
					return created;
				},
			);
		},

		async closeSession(input) {
			const parsed: CloseSessionInput = closeSessionInputSchema.parse(input);
			await closeChat(parsed.sessionId, {
				userClosed: parsed.userClosed === true,
			});
		},

		canRelaunchSession: (sessionId) => relaunchable(sessionId) !== null,

		async relaunchSession(sessionId, accountKey) {
			const found = relaunchable(sessionId);
			if (!found) return false;
			const { live, cwd, harnessSessionId, limited } = found;
			const queued = live.unfinished()?.pausedPrompts ?? [];
			const shutdown = options.live.dispose(sessionId);
			if (limited && (queued.length > 0 || accountKey))
				heldForRelaunch.set(sessionId, {
					prompts: queued,
					shutdown,
					accountKey,
				});
			await shutdown;
			if (options.sessions.get(sessionId)?.closedAt) {
				options.journal.announce(sessionId);
				return false;
			}
			if (!running(sessionId)) {
				commands.continueSession({
					sessionId,
					cwd,
					harnessSessionId,
					agentConfigId: live.agentConfigId,
					terminalId: live.terminalId,
				});
			}
			if (limited && queued.length === 0) {
				const successor = options.live.require(sessionId);
				if (!successor.busy && !successor.promptsSent && !successor.queuedCount)
					successor.promptOnceStarted([continuePrompt()]);
			}
			return true;
		},

		async closeScope(scopeId) {
			const closed = await options.live.disposeScope(scopeId);
			for (const sessionId of closed) {
				replays.delete(sessionId);
				heldForRelaunch.delete(sessionId);
				subagentItems.forget(sessionId);
				options.journal.announce(sessionId);
			}
		},

		async getTurnChanges({ cwd, ...input }) {
			const parsed = getTurnChangesInputSchema.parse(input);
			if (!options.checkpoints) return null;
			return options.checkpoints.changes({
				cwd,
				sessionId: parsed.sessionId,
				turnId: parsed.turnId,
				live: parsed.live === true,
				...turnAnchors(parsed.sessionId, parsed.anchorItemIds),
			});
		},

		undoTurnFiles({ cwd, ...input }) {
			const parsed = undoTurnFilesInputSchema.parse(input);
			return options.dedupe.run(`undoTurnFiles:${parsed.commandId}`, () => {
				const checkpoints = options.checkpoints;
				if (!checkpoints) {
					return Promise.resolve<TurnUndoResult>({
						status: "refused",
						reason: "unsupported",
					});
				}
				if (options.live.busyIn(cwd)) {
					return Promise.resolve<TurnUndoResult>({
						status: "refused",
						reason: "busy",
					});
				}
				return checkpoints.undo({
					cwd,
					sessionId: parsed.sessionId,
					turnId: parsed.turnId,
					paths: parsed.paths,
					...turnAnchors(parsed.sessionId, parsed.anchorItemIds),
				});
			});
		},

		getSession(input) {
			const parsed: GetSessionInput = getSessionInputSchema.parse(input);
			const seq = options.sessions.get(parsed.sessionId)
				? options.journal.cursor(parsed.sessionId).seq
				: null;
			// Reading the cursor can backfill the row, so read the row after it.
			const session = options.sessions.get(parsed.sessionId);
			const lastError =
				session?.status === "dead" ? lastErrorNotice(parsed.sessionId) : null;
			return {
				live: options.live.get(parsed.sessionId) !== null,
				session,
				cursor: session && seq !== null ? { epoch: session.epoch, seq } : null,
				...(lastError ? { lastError } : {}),
			};
		},

		getQueue(input) {
			const parsed: GetSessionInput = getSessionInputSchema.parse(input);
			const session = options.live.get(parsed.sessionId);
			if (!session) {
				return { live: false, paused: false, limited: false, prompts: [] };
			}
			return { live: true, ...session.queueState };
		},

		listSessions,

		async discoverSessions(input) {
			const parsed = discoverSessionsCommandSchema.parse(input);
			const [page, cwds] = await Promise.all([
				options.live.discoverSessions({
					harness: parsed.harness,
					scopeId: parsed.scopeId,
					cwd: parsed.cwd,
					...(parsed.agentConfigId
						? { agentConfigId: parsed.agentConfigId }
						: {}),
					...(parsed.cursor ? { cursor: parsed.cursor } : {}),
				}),
				equivalentPaths(parsed.cwd),
			]);
			return {
				...page,
				sessions: page.sessions.filter((session) =>
					cwds.has(pathKey(session.cwd)),
				),
			};
		},

		getItems(input) {
			const parsed: GetItemsInput = getItemsInputSchema.parse(input);
			const page = readPage(options.db, parsed.sessionId, {
				before: parsed.before,
				limit: parsed.limit,
			});
			if (!page.ok || parsed.nestedSubagents) return page;
			return {
				...page,
				envelopes: page.envelopes.filter(
					(envelope) => !subagentItems.hiddenFromFlatView(envelope),
				),
			};
		},

		getOutline(input) {
			const { sessionId, nestedSubagents } = getOutlineInputSchema.parse(input);
			const replayed = replaySession(sessionId);
			if (!replayed.ok) return replayed;
			const outline = outlineSnapshot(replayed.snapshot);
			if (nestedSubagents) return { ok: true, outline };
			return {
				ok: true,
				outline: {
					...outline,
					items: outline.items.filter(
						(stored) => !subagentItems.hides(sessionId, stored.item),
					),
				},
			};
		},

		getItemBodies(input) {
			const { sessionId, itemIds, nestedSubagents } =
				getItemBodiesInputSchema.parse(input);
			const replayed = replaySession(sessionId);
			if (!replayed.ok) return replayed;
			return {
				ok: true,
				items: itemIds.flatMap((id) => {
					const stored = replayed.snapshot.items.get(id);
					if (
						!stored ||
						(!nestedSubagents && subagentItems.hides(sessionId, stored.item))
					)
						return [];
					return [stored];
				}),
			};
		},
	};
	return commands;
}

async function equivalentPaths(path: string): Promise<Set<string>> {
	const paths = new Set([pathKey(path)]);
	const real = await realpath(path).catch(() => null);
	if (real) paths.add(pathKey(real));
	return paths;
}

export function pathKey(
	path: string,
	platform: NodeJS.Platform = process.platform,
): string {
	if (platform !== "win32") return resolve(path);
	return win32.resolve(path).toLowerCase();
}
