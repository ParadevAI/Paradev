import { randomUUID } from "node:crypto";
import {
	type ChatSelections,
	continuePrompt,
	sameMessage,
	sessionSelections,
	userStopOf,
	withoutWaitingContinues,
} from "@superset/chat/core";
import {
	type DiscoverSessionsResult,
	type DurableEvent,
	type Envelope,
	type GoalAction,
	type Item,
	isUsageLimitMessage,
	type PromptSwitch,
	promptNotQueuedMessage,
	promptSwitchSchema,
	type SessionState,
	sessionActivityStatus,
	sessionFailureKind,
	sessionStateSchema,
	type Turn,
	type TurnError,
	type UsageLimit,
	type UsageLimitAction,
	type UserContent,
	type UserMessage,
	wrapHiddenText,
} from "@superset/chat/protocol";
import type { SessionCheckpoints } from "../../checkpoints";
import type {
	AdapterEvent,
	DiscoverNativeSessionsInput,
	ForkCut,
	HarnessAdapter,
	HarnessStartOptions,
} from "../../harness";
import type { ChatJournal, SessionHandoff, StoppedTurn } from "../../journal";

export type LiveSessionOptions = {
	sessionId: string;
	scopeId: string;
	cwd?: string;
	harness: string;
	agentConfigId?: string;
	terminalId?: string;
	journal: ChatJournal;
	publish: (envelope: Envelope) => void;
	adapter: HarnessAdapter;
	checkpoints?: SessionCheckpoints;
	mintId?: () => string;
	now?: () => number;
	/** How long after a usage limit's reset the host waits before continuing. */
	usageLimitGraceMs?: number;
};

/** Providers can still refuse right at the reset; give them a moment. */
export const USAGE_LIMIT_GRACE_MS = 30_000;

/** The most a timer can wait; a reset further out is re-armed when it fires. */
const MAX_TIMER_MS = 2_147_483_647;

export type PromptResult = {
	itemId: string;
	queued: boolean;
};

export type QueueState = {
	paused: boolean;
	/** A usage limit holds the session. */
	limited: boolean;
	prompts: {
		itemId: string;
		clientId: string | undefined;
		content: UserContent[];
		/** `content` plus the hidden parts it leaves out. */
		fullContent: UserContent[];
		queuedAtMs: number;
	}[];
};

export type CarriedSession = {
	unanswered?: UserMessage | undefined;
	turn: Turn | null;
	canceledToolIds: ReadonlySet<string>;
	/** `replayKey`s of the stop notes the replaced session hid. */
	hiddenStopKeys: ReadonlySet<string>;
	/** Prompts still waiting in its queue, oldest first. */
	queued: { item: UserMessage; turnId: string }[];
};

/**
 * A replay mints new item ids for messages but keeps the agent's own id as the
 * last segment, so the same message matches across replays.
 */
export function replayKey(itemId: string): string {
	return itemId.slice(itemId.lastIndexOf(":") + 1);
}

export type UnfinishedSession = ChatSelections & {
	sessionId: string;
	scopeId: string;
	harness: string;
	harnessSessionId: string;
	terminalId?: string;
	interrupted: boolean;
	prompts: UserContent[][];
	pausedPrompts: UserContent[][];
};

type PendingPrompt = {
	item: UserMessage;
	content: UserContent[];
	/** The content as the caller gave it, hidden parts included. */
	typed?: UserContent[];
	turnId: string;
	seq: number;
	snapshotWorktree?: boolean;
	/** The worktree snapshot taken just before the prompt was sent. */
	before?: string | null;
};

function withoutQueued(item: UserMessage): UserMessage {
	const next = { ...item };
	delete next.queued;
	return next;
}

function withHiddenWrapped(content: UserContent[]): UserContent[] {
	return content.map((part) =>
		part.type === "text" && part.hidden
			? { type: "text" as const, text: wrapHiddenText(part.text) }
			: part,
	);
}

/** A queue moves between sessions as content alone, so the switch rides on the first part. */
function withSwitch(
	content: UserContent[],
	startWith: PromptSwitch | undefined,
): UserContent[] {
	const [first, ...rest] = content;
	return first && startWith ? [{ ...first, startWith }, ...rest] : content;
}

function takeSwitch(content: UserContent[]): {
	content: UserContent[];
	startWith?: PromptSwitch;
} {
	const [first, ...rest] = content;
	const parsed = promptSwitchSchema.safeParse(first?.startWith);
	if (!first || !parsed.success) return { content };
	const { startWith: _taken, ...part } = first;
	return { content: [part as UserContent, ...rest], startWith: parsed.data };
}

export class LiveSession {
	private readonly queue: PendingPrompt[] = [];
	private readonly pendingSteers: PendingPrompt[] = [];
	private steering: Promise<void> = Promise.resolve();
	private sent = 0;
	private awaitingTurn: PendingPrompt | null = null;
	private capturing: PendingPrompt | null = null;
	private readonly checkpointedTurns = new Set<string>();
	private readonly turnAnchors = new Map<string, string>();
	private steerTarget: string | null = null;
	private queuePaused = false;
	private limitedTurnId: string | null = null;
	private scheduleRevision = 0;
	private resumeTimer: ReturnType<typeof setTimeout> | null = null;
	private sessionState: SessionState;
	private currentTurn: Turn | null = null;
	private pump: Promise<void> | null = null;
	private stopped = false;
	private waitingForShutdown = false;
	private heldUntilStarted: UserContent[][] = [];
	private heldPaused: UserContent[][] = [];
	private recoveringQueue = false;
	private restoredQueue: CarriedSession["queued"] = [];
	private queueSource: {
		sessionId: string;
		queued: CarriedSession["queued"];
	} | null = null;
	private onHeldReleased: (() => void) | null = null;
	private carriedFailure: Turn | null = null;
	private readonly stoppedBeforeRecovery: Turn[] = [];
	private unanswered: UserMessage | undefined;
	private replayedPromptId: string | undefined;
	private carriedCanceledToolIds: ReadonlySet<string> = new Set();
	private hiddenStopKeys: ReadonlySet<string> = new Set();
	/** Queued prompts taken from the replaced session, not yet claimed by a resume. */
	private carriedQueue: UserContent[][] = [];
	private carriedPrompts = 0;
	/** The agent's "stopped by user" note the shutdown wrote, replayed after the last prompt. */
	private replayedShutdownStop: { item: UserMessage; turnId: string } | null =
		null;
	private carriedAtMs: number | null = null;
	private readonly turnStarts = new Map<string, number>();
	/** Replays stamp items ahead of the clock to keep their order. */
	private latestStartMs = 0;
	/** Turns a user prompt started, and those of them that have shown anything yet. */
	private readonly promptedTurns = new Set<string>();
	private readonly turnsWithOutput = new Set<string>();
	private readonly seenTurns = new Set<string>();
	/** False when the agent died before it reported any other status. */
	private readonly started: Promise<boolean>;
	private awaitingStartup = true;
	private settleStarted: (started: boolean) => void = () => {};

	constructor(private readonly options: LiveSessionOptions) {
		this.sessionState = { status: "starting", harness: options.harness };
		this.started = new Promise((resolve) => {
			this.settleStarted = resolve;
		});
	}

	get sessionId(): string {
		return this.options.sessionId;
	}

	get scopeId(): string {
		return this.options.scopeId;
	}

	get terminalId(): string | undefined {
		return this.options.terminalId;
	}

	get cwd(): string | undefined {
		return this.options.cwd;
	}

	hasConfirmedModel(modelId: string): boolean {
		return (
			sessionSelections(this.sessionState).modelId === modelId &&
			(this.options.adapter.hasConfirmedModel?.(modelId) ?? true)
		);
	}

	get busy(): boolean {
		return this.isBusy();
	}

	get harness(): string {
		return this.options.harness;
	}

	get agentConfigId(): string | undefined {
		return this.options.agentConfigId;
	}

	supportsNativeDiscovery(): boolean {
		return typeof this.options.adapter.discoverSessions === "function";
	}

	discoverSessions(
		input: DiscoverNativeSessionsInput,
	): Promise<DiscoverSessionsResult> {
		const discover = this.options.adapter.discoverSessions;
		if (!discover) return Promise.resolve({ supported: false, sessions: [] });
		return discover.call(this.options.adapter, input);
	}

	get state(): SessionState {
		return this.sessionState;
	}

	get turn(): Turn | null {
		return this.currentTurn;
	}

	/** Prompts this session has taken, typed or resumed; replays of history do not count. */
	get promptsSent(): number {
		return this.sent - this.carriedPrompts;
	}

	get queuedCount(): number {
		return this.queue.length;
	}

	unfinished(): UnfinishedSession | null {
		const harnessSessionId = this.sessionState.harnessSessionId;
		if (!harnessSessionId || this.sessionState.status === "dead") return null;
		const interrupted =
			this.currentTurn?.status === "running" ||
			(this.sessionState.backgroundTasks?.length ?? 0) > 0;
		const inFlight = this.inFlight();
		const waiting = [...this.pendingSteers, ...this.queue];
		const prompts = [
			...(inFlight ? [inFlight] : []),
			...(this.queuePaused ? [] : waiting),
		]
			.map((pending) => withSwitch(pending.content, pending.item.startWith))
			.concat(this.heldUntilStarted);
		const pausedPrompts = (this.queuePaused ? waiting : [])
			.map((pending) => withSwitch(pending.content, pending.item.startWith))
			.concat(this.heldPaused);
		if (!interrupted && prompts.length === 0 && pausedPrompts.length === 0) {
			return null;
		}
		return {
			sessionId: this.options.sessionId,
			scopeId: this.options.scopeId,
			harness: this.options.harness,
			harnessSessionId,
			terminalId: this.options.terminalId,
			...sessionSelections(this.sessionState),
			...withoutWaitingContinues({ interrupted, prompts, pausedPrompts }),
		};
	}

	// Previous agents settle unfinished journal entries at the end of shutdown.
	deferPromptsUntil(shutdown: Promise<void>): void {
		this.waitingForShutdown = true;
		const release = () => {
			this.waitingForShutdown = false;
			if (this.stopped) return;
			try {
				this.releaseHeldPrompts();
			} catch (error) {
				this.fail(error);
			}
		};
		void shutdown.then(release, release);
	}

	promptOnceStarted(
		prompts: UserContent[][],
		pausedPrompts: UserContent[][] = [],
		onReleased?: () => void,
	): void {
		const toRun = prompts.filter((content) => !this.claimCarried(content));
		const resumesCarried = toRun.length < prompts.length;
		this.heldUntilStarted.push(...toRun);
		this.heldPaused.push(
			...pausedPrompts.filter((content) => !this.claimCarried(content)),
		);
		if (resumesCarried) {
			this.carriedPrompts = 0;
			const waiting = this.heldPaused.splice(0);
			this.heldUntilStarted.push(...waiting);
		}
		this.onHeldReleased = onReleased ?? null;
		this.releaseHeldPrompts();
		if (resumesCarried) this.resumeQueue();
	}

	/** A resumed prompt the replaced session's queue already brought over. */
	private claimCarried(content: UserContent[]): boolean {
		const key = JSON.stringify(content);
		const index = this.carriedQueue.findIndex(
			(carried) => JSON.stringify(carried) === key,
		);
		if (index === -1) return false;
		this.carriedQueue.splice(index, 1);
		return true;
	}

	/**
	 * Shows `turn`, a failure that ended the chat this one replaces, once the
	 * agent has started: after any history it replays, so it reads as the
	 * latest turn.
	 */
	/**
	 * What the agent's replay of history cannot know, taken from the session
	 * this one replaces. Its replay reports commands Paradev stopped as failed,
	 * and replays the stop notes a shutdown made the agent write.
	 */
	carryFrom(replaced: CarriedSession, sourceId: string): void {
		this.carriedCanceledToolIds = replaced.canceledToolIds;
		this.hiddenStopKeys = replaced.hiddenStopKeys;
		this.unanswered = replaced.unanswered;
		if (replaced.turn) this.carryFailedTurn(replaced.turn);
		if (replaced.queued.length === 0) return;
		this.recoveringQueue = !!sessionFailureKind(replaced.turn?.error);
		if (this.recoveringQueue)
			this.queueSource = { sessionId: sourceId, queued: replaced.queued };
		this.carriedQueue = replaced.queued.map(({ item }) =>
			withSwitch(item.content, item.startWith),
		);
		this.carriedPrompts += replaced.queued.length;
		this.heldPaused.push(...this.carriedQueue);
		this.releaseHeldPrompts();
	}

	restoreQueue(queued: CarriedSession["queued"]): void {
		this.restoredQueue = queued;
		this.recoveringQueue = true;
		this.carriedPrompts += queued.length;
		this.releaseHeldPrompts();
	}

	carryFailedTurn(turn: Turn): void {
		this.carriedFailure = turn;
		this.releaseCarriedFailure();
	}

	start(startOptions: HarnessStartOptions): void {
		this.emitSession({ status: "starting", queueControls: true });
		this.pump = this.run(this.options.adapter.start(startOptions)).catch(
			(error: unknown) => {
				try {
					this.fail(error);
				} catch {
					this.stopped = true;
				}
			},
		);
	}

	prompt(
		content: UserContent[],
		clientId: string,
		options: {
			steerTurnId?: string;
			handoff?: SessionHandoff;
			softSteer?: boolean;
			snapshotWorktree?: boolean;
			startWith?: PromptSwitch | undefined;
		} = {},
	): PromptResult {
		const { steerTurnId, softSteer, snapshotWorktree, startWith } = options;
		const itemId = this.mintId();
		const seq = ++this.sent;
		const shown = content.filter(
			(part) => !(part.type === "text" && part.hidden),
		);
		const sent = withHiddenWrapped(content);
		const running =
			steerTurnId !== undefined && !startWith && this.queue.length === 0
				? this.steerableTurn(steerTurnId)
				: null;
		if (running) {
			const item: UserMessage = {
				id: itemId,
				kind: "user_message",
				clientId,
				startedAtMs: this.now(),
				content: shown,
			};
			this.injectInto(running, {
				item,
				content: sent,
				turnId: this.mintId(),
				seq,
				snapshotWorktree,
			});
			return { itemId, queued: false };
		}
		const limited = this.sessionState.usageLimit !== undefined;
		const queued = this.isBusy() || limited;
		const item: UserMessage = {
			id: itemId,
			kind: "user_message",
			clientId,
			startedAtMs: this.now(),
			content: shown,
			...(queued ? { queued: true } : {}),
			...(startWith ? { startWith } : {}),
		};
		const turnId = this.mintId();
		if (queued) {
			this.queue.push({
				item,
				content: sent,
				typed: content,
				turnId,
				seq,
				snapshotWorktree,
			});
			this.appendDurable({ type: "item", item, turnId });
			if (limited && !this.queuePaused) {
				this.queuePaused = true;
				this.emitSession({
					queuePaused: true,
					queuePausedByLimit: true,
					queuePausedByRecovery: false,
					queuePausedByShutdown: false,
				});
			}
			if (
				steerTurnId &&
				!softSteer &&
				this.currentTurn?.id === steerTurnId &&
				this.currentTurn.status === "running"
			) {
				this.steerQueued(itemId);
			}
			return { itemId, queued: true };
		}
		this.appendDurable({ type: "item", item, turnId }, options.handoff);
		this.deliver({ item, content: sent, turnId, seq, snapshotWorktree });
		return { itemId, queued: false };
	}

	/** Writes finished turns and items from another session's transcript into this one. */
	seed(events: DurableEvent[]): void {
		for (const event of events) this.appendDurable(event);
	}

	removeQueued(itemId: string): void {
		const index = this.requireQueuedIndex(itemId);
		const [removed] = this.queue.splice(index, 1);
		if (!removed) return;
		if (this.steerTarget === itemId) this.steerTarget = null;
		this.discard(removed);
		this.unpauseIfEmpty();
	}

	updateQueued(itemId: string, content: UserContent[]): void {
		const pending = this.queue[this.requireQueuedIndex(itemId)];
		if (!pending) return;
		pending.content = content;
		pending.item = { ...pending.item, content };
		this.appendDurable({
			type: "item",
			item: pending.item,
			turnId: pending.turnId,
		});
	}

	steerQueued(itemId: string): void {
		const index = this.requireQueuedIndex(itemId);
		const [steered] = this.queue.splice(index, 1);
		if (!steered) return;
		const running = steered.item.startWith ? null : this.steerableTurn();
		if (running) {
			if (this.steerTarget === itemId) this.steerTarget = null;
			if (this.queuePaused) {
				this.queuePaused = false;
				this.emitSession({ queuePaused: false });
			}
			this.injectInto(
				running,
				{ ...steered, item: this.delivered(steered.item) },
				true,
			);
			return;
		}
		this.steerFirst(steered);
	}

	private steerFirst(steered: PendingPrompt): void {
		this.queue.unshift(steered);
		if (this.waitingForShutdown || this.heldUntilStarted.length > 0) {
			this.steerTarget = steered.item.id;
			return;
		}
		if (this.queuePaused) {
			this.queuePaused = false;
			this.emitSession({ queuePaused: false });
		}
		if (this.currentTurn?.status === "running") {
			this.steerTarget = steered.item.id;
			this.options.adapter.cancelTurn();
		} else if (this.inFlight()) {
			this.steerTarget = steered.item.id;
		} else {
			this.queue.shift();
			this.deliver(steered);
		}
	}

	get queueState(): QueueState {
		return {
			paused: this.queuePaused,
			limited: this.sessionState.usageLimit !== undefined,
			prompts: this.queue.map(({ item, typed }) => ({
				itemId: item.id,
				clientId: item.clientId,
				content: item.content,
				fullContent: typed ?? item.content,
				queuedAtMs: item.startedAtMs,
			})),
		};
	}

	resumeQueue(): void {
		const limited = this.sessionState.usageLimit !== undefined;
		if (!this.queuePaused && !limited) return;
		this.clearResumeTimer();
		this.queuePaused = false;
		this.emitSession({ queuePaused: false, usageLimit: undefined });
		if (this.currentTurn?.status !== "running" && !this.inFlight()) {
			this.deliverNextQueued();
		}
	}

	get usageLimitRevision() {
		return this.scheduleRevision;
	}

	respondToUsageLimit(action: UsageLimitAction): void {
		const limit = this.sessionState.usageLimit;
		if (this.stopped || !limit) return;
		this.scheduleRevision++;
		switch (action) {
			case "resume":
				this.resumeAfterLimit();
				return;
			case "dismiss":
				this.clearResumeTimer();
				this.emitSession({ usageLimit: undefined });
				return;
			case "resume_at_reset":
				if (limit.resetsAtMs === undefined) return;
				this.emitSession({
					usageLimit: {
						...limit,
						resumeAtReset: true,
						resumesAtMs: limit.resetsAtMs + this.usageLimitGraceMs(),
					},
				});
				this.armResumeTimer(limit.resetsAtMs);
				return;
			case "cancel_resume_at_reset": {
				this.clearResumeTimer();
				const { resumesAtMs: _cancelled, ...rest } = limit;
				this.emitSession({ usageLimit: { ...rest, resumeAtReset: false } });
				return;
			}
		}
	}

	/**
	 * Continues the work the refusal cut short: the next queued prompt if
	 * there is one, else a plain "Continue". Every way out of a limit that
	 * keeps the session uses it.
	 */
	private resumeAfterLimit(): void {
		const idle = this.currentTurn?.status !== "running" && !this.inFlight();
		this.resumeQueue();
		if (idle && this.queue.length === 0 && !this.inFlight()) {
			this.prompt(continuePrompt(), this.mintId());
		}
	}

	private usageLimitGraceMs(): number {
		return this.options.usageLimitGraceMs ?? USAGE_LIMIT_GRACE_MS;
	}

	private armResumeTimer(resetsAtMs: number): void {
		this.clearResumeTimer();
		const grace = this.usageLimitGraceMs();
		const wait = resetsAtMs + grace - this.now();
		this.resumeTimer = setTimeout(
			() => {
				this.resumeTimer = null;
				if (this.stopped || !this.sessionState.usageLimit?.resumeAtReset) {
					return;
				}
				if (this.now() < resetsAtMs + grace) {
					this.armResumeTimer(resetsAtMs);
					return;
				}
				try {
					this.resumeAfterLimit();
				} catch (error) {
					this.fail(error);
				}
			},
			Math.min(Math.max(wait, 0), MAX_TIMER_MS),
		);
	}

	private clearResumeTimer(): void {
		if (this.resumeTimer === null) return;
		clearTimeout(this.resumeTimer);
		this.resumeTimer = null;
	}

	/** A refused turn stops the queue until someone chooses to go on. */
	private limitReached(limit: UsageLimit): void {
		this.scheduleRevision++;
		this.limitedTurnId = this.currentTurn?.id ?? null;
		const pausing = this.queue.length > 0 && !this.queuePaused;
		if (pausing) this.queuePaused = true;
		this.emitSession({
			queuePaused: this.queuePaused,
			usageLimit: limit,
			...(pausing
				? {
						queuePausedByLimit: true,
						queuePausedByRecovery: false,
						queuePausedByShutdown: false,
					}
				: {}),
		});
	}

	/** A failed turn the limit refused carries the limit's kind, whichever harness reported it. */
	private withLimitKind(turn: Turn): Turn {
		if (turn.status !== "failed" || !turn.error) return turn;
		if (turn.error.kind === "usage_limit") return turn;
		const limited =
			turn.id === this.limitedTurnId || isUsageLimitMessage(turn.error.message);
		return limited
			? { ...turn, error: { ...turn.error, kind: "usage_limit" } }
			: turn;
	}

	cancelTurn(turnId?: string, pauseQueue = false): void {
		const target =
			this.currentTurn?.status === "running"
				? this.currentTurn.id
				: this.inFlight()?.turnId;
		if (turnId !== undefined && turnId !== target) return;
		const capturing = this.capturing;
		if (capturing && this.currentTurn?.status !== "running") {
			this.capturing = null;
			this.discard(capturing);
			// The agent's mode events during the switch were stored as "running".
			const settled = capturing.item.startWith
				? { status: "idle" as const }
				: {};
			if (pauseQueue && this.queue.length > 0 && !this.queuePaused) {
				this.queuePaused = true;
				this.emitSession({
					...settled,
					queuePaused: true,
					queuePausedByLimit: false,
					queuePausedByRecovery: false,
					queuePausedByShutdown: false,
				});
				return;
			}
			this.emitSession(settled);
			this.deliverNextQueued();
			return;
		}
		const steering =
			this.steerTarget !== null && this.queue[0]?.item.id === this.steerTarget;
		const waiting = this.queue.length + this.pendingSteers.length;
		if (pauseQueue && !steering && waiting > 0 && !this.queuePaused) {
			this.queuePaused = true;
			this.emitSession({
				queuePaused: true,
				queuePausedByLimit: false,
				queuePausedByRecovery: false,
				queuePausedByShutdown: false,
			});
		}
		if (this.sessionState.goal?.status === "active")
			void this.controlGoal("pause").catch(() => false);
		this.options.adapter.cancelTurn();
	}

	respondToApproval(
		approvalId: string,
		decision: Parameters<HarnessAdapter["respondToApproval"]>[1],
	): void {
		this.options.adapter.respondToApproval(approvalId, decision);
	}

	setMode(modeId: string): Promise<boolean> {
		return this.options.adapter.setMode(modeId);
	}

	/** Null when the agent cannot say which start selections it took. */
	startSelections(): Promise<ChatSelections | null> {
		return this.options.adapter.startSelections?.() ?? Promise.resolve(null);
	}

	setConfigOption(configId: string, value: string): Promise<boolean> {
		if (!this.options.adapter.setConfigOption) {
			throw new Error("this agent has no settings to change");
		}
		const limited = this.sessionState.usageLimit !== undefined;
		const picksOtherModel = this.sessionState.configOptions?.some(
			(option) =>
				option.id === configId &&
				option.category === "model" &&
				option.currentValue !== value,
		);
		const taken = this.options.adapter.setConfigOption(configId, value);
		if (!limited || !picksOtherModel) return taken;
		return taken.then((accepted) => {
			if (accepted && !this.stopped && this.sessionState.usageLimit) {
				this.resumeAfterLimit();
			}
			return accepted;
		});
	}

	stopBackgroundTask(taskId: string): Promise<boolean> {
		return (
			this.options.adapter.stopBackgroundTask?.(taskId) ??
			Promise.resolve(false)
		);
	}

	controlGoal(action: GoalAction): Promise<boolean> {
		return this.options.adapter.controlGoal?.(action) ?? Promise.resolve(false);
	}

	steerSubagent(taskId: string, content: UserContent[]): Promise<boolean> {
		return (
			this.options.adapter.steerSubagent?.(
				taskId,
				withHiddenWrapped(content),
			) ?? Promise.resolve(false)
		);
	}

	backgroundSubagent(taskId: string): Promise<boolean> {
		return (
			this.options.adapter.backgroundSubagent?.(taskId) ??
			Promise.resolve(false)
		);
	}

	/** False when the agent died before it reported any other status. */
	whenStarted(): Promise<boolean> {
		return this.started;
	}

	/** Null when this agent cannot branch the session. */
	async forkSource(cut?: ForkCut): Promise<string | null> {
		if (!(await this.started)) return null;
		const harnessSessionId = this.sessionState.harnessSessionId;
		if (!harnessSessionId || !this.options.adapter.canFork?.(cut)) return null;
		return harnessSessionId;
	}

	/** `error` says why the agent went away, when the user did not stop it. */
	async dispose(error?: TurnError): Promise<void> {
		this.settleStarted(false);
		this.stopped = true;
		this.clearResumeTimer();
		this.interruptRunningTurn(this.now(), error);
		this.clearPending({ keepQueued: false });
		const exited = this.options.adapter.dispose();
		// Before the wait: another agent can take this chat over while this one exits.
		if (this.sessionState.backgroundTasks?.length)
			this.emitSession({ backgroundTasks: [], awaitingBackground: false });
		await exited;
		await this.pump;
		this.settleStranded();
	}

	private async run(stream: AsyncIterable<AdapterEvent>): Promise<void> {
		try {
			for await (const event of stream) {
				if (this.stopped) return;
				this.handle(event);
			}
			if (!this.stopped) throw new Error("The agent exited");
		} finally {
			this.settleStarted(false);
			this.stopped = true;
			this.clearResumeTimer();
		}
	}

	private handle(event: AdapterEvent): void {
		switch (event.kind) {
			case "item":
				if (event.item.kind !== "user_message") {
					this.turnsWithOutput.add(event.turnId);
				}
				if (
					event.item.kind === "tool_call" &&
					this.checkpointedTurns.has(event.turnId) &&
					!this.turnAnchors.has(event.turnId)
				) {
					this.turnAnchors.set(event.turnId, event.item.id);
				}
				if (this.unanswered && event.item.kind !== "notice") {
					this.replayedPromptId =
						event.item.kind === "user_message" &&
						sameMessage(event.item as UserMessage, this.unanswered)
							? event.item.id
							: undefined;
				}
				this.noteReplayedStop(event.item, event.turnId);
				this.appendDurable({
					type: "item",
					item: this.withCarriedCancel(event.item),
					turnId: event.turnId,
				});
				return;
			case "turn": {
				const turn = this.withLimitKind(this.afterCarriedFailure(event.turn));
				if (event.revision) {
					this.reviseTurn(turn);
					return;
				}
				const previous = this.currentTurn;
				// ACP history can arrive as a new, already completed turn, so only a failure counts.
				const failedToStart =
					event.turn.status === "failed" && !this.seenTurns.has(event.turn.id);
				this.seenTurns.add(event.turn.id);
				this.currentTurn = turn;
				this.appendDurable({ type: "turn", turn: this.currentTurn });
				if (
					previous?.id === event.turn.id &&
					previous.status === event.turn.status
				)
					return;
				const limitText =
					event.turn.status === "failed" &&
					isUsageLimitMessage(event.turn.error?.message ?? "");
				if (limitText && !this.sessionState.usageLimit) {
					this.limitReached({ hitAtMs: this.now() });
				}
				if (event.turn.status === "running") {
					this.attributeAwaitingPrompt(event.turn.id);
					const steered = this.steerTarget;
					this.steerTarget = null;
					if (steered && this.queue[0]?.item.id === steered) {
						this.options.adapter.cancelTurn();
					}
				} else {
					if (failedToStart) this.attributeAwaitingPrompt(event.turn.id);
					if (event.turn.status === "interrupted") {
						if (this.carriedFailure && this.promptedTurns.has(turn.id))
							this.stoppedBeforeRecovery.push(turn);
						this.settleStranded({
							turnId: event.turn.id,
							background: new Set(
								(this.sessionState.backgroundTasks ?? []).map(
									(task) => task.id,
								),
							),
						});
					}
					this.noteSilentTurn(event.turn);
					this.settleCheckpoint(event.turn.id);
					if (!sessionFailureKind(event.turn.error)) {
						this.deliverNextQueued();
						if (
							failedToStart &&
							this.sessionState.status === "running" &&
							!this.isBusy()
						) {
							this.emitSession({ status: "idle" });
						}
					}
				}
				return;
			}
			case "session":
				if (event.session.status === "dead") {
					this.stopped = true;
					this.clearResumeTimer();
					this.clearPending({
						keepQueued: !!sessionFailureKind(this.currentTurn?.error),
					});
				}
				if (event.session.status && event.session.status !== "starting") {
					this.awaitingStartup = false;
					this.settleStarted(event.session.status !== "dead");
				}
				if (event.session.usageLimit) {
					const { usageLimit, ...rest } = event.session;
					this.emitSession(rest);
					this.limitReached(usageLimit);
				} else {
					this.emitSession(event.session);
				}
				this.releaseCarriedFailure();
				this.releaseHeldPrompts();
				return;
			case "delta":
				this.options.publish({
					v: 1,
					sessionId: this.options.sessionId,
					ts: this.now(),
					delta: event.delta,
				});
				return;
		}
	}

	private noteReplayedStop(item: Item, turnId: string): void {
		if (this.carriedFailure?.error?.kind !== "host_stopped") return;
		if (item.kind !== "user_message") return;
		this.replayedShutdownStop = userStopOf(item, this.options.harness)
			? { item: item as UserMessage, turnId }
			: null;
	}

	private withCarriedCancel(item: Item): Item {
		if (
			item.kind === "tool_call" &&
			item.status === "failed" &&
			this.carriedCanceledToolIds.has(item.id)
		)
			return { ...item, status: "canceled" };
		if (
			item.kind === "user_message" &&
			this.hiddenStopKeys.has(replayKey(item.id))
		)
			return { ...item, discarded: true };
		return item;
	}

	private releaseCarriedFailure(): void {
		const turn = this.carriedFailure;
		if (!turn || this.awaitingStartup) return;
		this.carriedFailure = null;
		const shutdownStop = this.replayedShutdownStop;
		this.replayedShutdownStop = null;
		if (shutdownStop) {
			this.appendDurable({
				type: "item",
				item: { ...shutdownStop.item, discarded: true },
				turnId: shutdownStop.turnId,
			});
		}
		const at = Math.max(this.now(), this.latestStartMs + 1);
		this.carriedAtMs = at;
		this.appendDurable({
			type: "turn",
			turn: { ...turn, startedAtMs: at, completedAtMs: at },
		});
		if (this.unanswered) {
			this.appendDurable({
				type: "item",
				turnId: turn.id,
				item: {
					...this.unanswered,
					id: this.replayedPromptId ?? this.unanswered.id,
					startedAtMs: at,
				},
			});
			this.unanswered = undefined;
			this.replayedPromptId = undefined;
		}
		this.appendDurable({
			type: "item",
			item: {
				id: this.mintId(),
				kind: "notice",
				noticeKind: "error",
				text: turn.error?.message ?? "",
				startedAtMs: at,
				completedAtMs: at,
			},
			turnId: turn.id,
		});
		for (const stopped of this.stoppedBeforeRecovery.splice(0)) {
			const ordered = this.afterCarriedFailure(stopped);
			this.reviseTurn({ ...ordered, completedAtMs: ordered.startedAtMs });
		}
	}

	private reviseTurn(turn: Turn): void {
		if (this.currentTurn?.id === turn.id) this.currentTurn = turn;
		this.appendDurable({ type: "turn", turn });
	}

	/**
	 * After a long replay the agent's clock gives new turns starts at or before
	 * the carried failure's, and a tie sorts at random. Each new turn starts
	 * after everything written so far, decided once so its later events agree.
	 */
	private afterCarriedFailure(turn: Turn): Turn {
		if (this.carriedAtMs === null) return turn;
		let startedAtMs = this.turnStarts.get(turn.id);
		if (startedAtMs === undefined) {
			startedAtMs = Math.max(turn.startedAtMs, this.latestStartMs + 1);
			this.turnStarts.set(turn.id, startedAtMs);
		}
		return startedAtMs === turn.startedAtMs ? turn : { ...turn, startedAtMs };
	}

	private releaseHeldPrompts(): void {
		if (this.waitingForShutdown || this.awaitingStartup) return;
		const status = this.sessionState.status;
		const held = this.heldUntilStarted.splice(0);
		const paused = this.heldPaused.splice(0);
		const recoveringQueue = this.recoveringQueue;
		this.recoveringQueue = false;
		const onReleased = this.onHeldReleased;
		this.onHeldReleased = null;
		if (status === "dead") return;
		const ready = held.map((content) => this.queuedPrompt(content));
		if (
			ready.length &&
			this.steerTarget &&
			this.queue[0]?.item.id === this.steerTarget
		) {
			this.steerTarget = null;
			const selected = this.queue.shift();
			if (selected) ready.unshift(selected);
		}
		const idle = this.currentTurn?.status !== "running" && !this.inFlight();
		const first = idle && this.queuePaused ? ready.shift() : undefined;
		this.queue.unshift(...ready);
		if (first) this.deliver(first);
		else if (idle) this.deliverNextQueued();
		onReleased?.();
		this.queue.push(...paused.map((content) => this.queuedPrompt(content)));
		if (this.queueSource) {
			const { sessionId, queued } = this.queueSource;
			this.queueSource = null;
			for (const { item, turnId } of queued) {
				this.options.journal.append(sessionId, {
					type: "item",
					turnId,
					item: { ...withoutQueued(item), discarded: true },
				});
			}
		}
		if (paused.length === 0 && this.restoredQueue.length === 0) return;
		for (const { item, turnId } of this.restoredQueue.splice(0))
			this.queue.push({
				item,
				turnId,
				content: item.content,
				seq: ++this.sent,
			});
		if (!this.queuePaused) {
			this.queuePaused = true;
			this.emitSession({
				queuePaused: true,
				queuePausedByLimit: false,
				queuePausedByShutdown: !recoveringQueue,
				queuePausedByRecovery: recoveringQueue,
			});
		}
	}

	private queuedPrompt(carried: UserContent[]): PendingPrompt {
		const { content, startWith } = takeSwitch(carried);
		const item: UserMessage = {
			id: this.mintId(),
			kind: "user_message",
			clientId: this.mintId(),
			startedAtMs: this.now(),
			content,
			queued: true,
			...(startWith ? { startWith } : {}),
		};
		const turnId = this.mintId();
		this.appendDurable({ type: "item", item, turnId });
		return { item, content, turnId, seq: ++this.sent };
	}

	/** A turn that ends as if it worked but shows nothing would otherwise read as success. */
	private noteSilentTurn(turn: Turn): void {
		const prompted = this.promptedTurns.delete(turn.id);
		const showed = this.turnsWithOutput.delete(turn.id);
		if (!prompted || showed || turn.status !== "completed") return;
		const at = this.now();
		this.appendDurable({
			type: "item",
			item: {
				id: this.mintId(),
				kind: "notice",
				noticeKind: "error",
				text: "The agent finished without replying. It may have failed to reach its model.",
				startedAtMs: at,
				completedAtMs: at,
			},
			turnId: turn.id,
		});
	}

	private attributeAwaitingPrompt(turnId: string): void {
		const awaiting = this.awaitingTurn;
		if (!awaiting) return;
		this.promptedTurns.add(turnId);
		this.awaitingTurn = null;
		if (this.options.checkpoints) {
			this.checkpointedTurns.add(turnId);
			this.options.checkpoints.turnStarted(turnId, awaiting.before ?? null);
		}
		this.appendDurable({
			type: "item",
			item: withoutQueued(awaiting.item),
			turnId,
		});
	}

	/** The prompt on its way to the agent: being snapshotted for, or sent and awaiting its turn. */
	private inFlight(): PendingPrompt | null {
		return this.awaitingTurn ?? this.capturing;
	}

	private deliver(prompt: PendingPrompt): void {
		const checkpoints = prompt.snapshotWorktree
			? this.options.checkpoints
			: undefined;
		const { startWith } = prompt.item;
		if (!checkpoints && !startWith) {
			this.awaitingTurn = prompt;
			this.send(prompt);
			return;
		}
		this.capturing = prompt;
		const captured = checkpoints?.capture().catch((error: unknown) => {
			console.warn("[chat-runtime] checkpoint failed", error);
			return null;
		});
		const switched = startWith ? this.switchTo(startWith) : true;
		void Promise.all([captured, switched]).then(([before, ready]) => {
			if (this.capturing !== prompt) return;
			this.capturing = null;
			if (this.stopped) return;
			if (this.currentTurn?.status === "running") {
				this.requeueFirst(prompt);
				return;
			}
			if (!ready) {
				if (this.steerTarget === prompt.item.id) this.steerTarget = null;
				this.queuePaused = true;
				this.requeueFirst(prompt);
				this.emitSession({
					status: "idle",
					queuePaused: true,
					queuePausedByLimit: false,
					queuePausedByRecovery: true,
					queuePausedByShutdown: false,
				});
				this.noteError(
					"The agent did not switch modes, so your message waits in the queue.",
					prompt.turnId,
				);
				return;
			}
			prompt.before = before;
			this.awaitingTurn = prompt;
			try {
				this.send(prompt);
			} catch (error) {
				this.refuse(prompt, error);
			}
		});
	}

	/** An agent that is not up yet refuses a mode it takes once it has started. */
	private async switchTo(change: PromptSwitch): Promise<boolean> {
		const starting = this.sessionState.status === "starting";
		try {
			if (!("modeId" in change))
				return await this.setConfigOption(change.configId, change.value);
			if (await this.setMode(change.modeId)) return true;
			if (!starting || !(await this.started)) return false;
			return await this.setMode(change.modeId);
		} catch (error) {
			console.warn(
				`[chat-runtime] could not switch ${this.options.sessionId} before its prompt`,
				error,
			);
			return false;
		}
	}

	/** The agent turned down a prompt sent after its snapshot, when no caller waits on it any more. */
	private refuse(prompt: PendingPrompt, error: unknown): void {
		if (!prompt.item.queued) this.discard(prompt);
		this.noteError(
			error instanceof Error ? error.message : String(error),
			prompt.turnId,
		);
		this.emitSession({});
		try {
			this.deliverNextQueued();
		} catch (next) {
			this.fail(next);
		}
	}

	private noteError(text: string, turnId: string): void {
		const at = this.now();
		this.appendDurable({
			type: "item",
			item: {
				id: this.mintId(),
				kind: "notice",
				noticeKind: "error",
				text,
				startedAtMs: at,
				completedAtMs: at,
			},
			turnId,
		});
	}

	/** The prompt could not run yet and goes back to the head of the queue. */
	private requeueFirst(prompt: PendingPrompt): void {
		const item: UserMessage = { ...prompt.item, queued: true };
		this.appendDurable({ type: "item", item, turnId: prompt.turnId });
		this.queue.unshift({ ...prompt, item });
		this.emitSession({});
	}

	private settleCheckpoint(turnId: string): void {
		if (!this.checkpointedTurns.delete(turnId)) return;
		const itemId = this.turnAnchors.get(turnId);
		this.turnAnchors.delete(turnId);
		const harnessSessionId = this.sessionState.harnessSessionId;
		this.options.checkpoints?.turnSettled(
			turnId,
			itemId && harnessSessionId ? { harnessSessionId, itemId } : undefined,
		);
	}

	private send(prompt: PendingPrompt): void {
		try {
			this.options.adapter.prompt(prompt.content);
		} catch (error) {
			this.awaitingTurn = null;
			if (prompt.item.queued) this.discard(prompt);
			throw error;
		}
	}

	private steerableTurn(expectedTurnId?: string): Turn | null {
		if (this.waitingForShutdown || this.heldUntilStarted.length > 0)
			return null;
		const turn = this.currentTurn;
		if (turn?.status !== "running" || this.inFlight()) return null;
		if (expectedTurnId && expectedTurnId !== turn.id) return null;
		return this.options.adapter.canSteer?.() ? turn : null;
	}

	private delivered(item: UserMessage): UserMessage {
		return { ...withoutQueued(item), startedAtMs: this.now() };
	}

	private injectInto(
		turn: Turn,
		prompt: PendingPrompt,
		selected = false,
	): void {
		this.appendDurable({ type: "item", item: prompt.item, turnId: turn.id });
		this.pendingSteers.push(prompt);
		this.steering = this.steering.then(async () => {
			if (this.stopped) return;
			const mayDispatch =
				this.currentTurn?.id === turn.id &&
				!this.queuePaused &&
				(selected || this.queue.length === 0);
			const taken =
				mayDispatch &&
				(await Promise.resolve(this.options.adapter.steer?.(prompt.content))
					.then(Boolean)
					.catch(() => false));
			const index = this.pendingSteers.indexOf(prompt);
			if (index === -1) return;
			this.pendingSteers.splice(index, 1);
			if (!taken) this.fallBack(prompt, selected ? turn.id : undefined);
			if (this.currentTurn?.status !== "running" && !this.inFlight()) {
				this.deliverNextQueued();
			}
		});
	}

	private fallBack(prompt: PendingPrompt, selectedTurnId?: string): void {
		const item: UserMessage = { ...prompt.item, queued: true };
		const pending = { ...prompt, item };
		this.appendDurable({ type: "item", item, turnId: prompt.turnId });
		if (selectedTurnId !== undefined) {
			if (
				this.queuePaused ||
				this.currentTurn?.id !== selectedTurnId ||
				this.inFlight()
			)
				this.queue.unshift(pending);
			else this.steerFirst(pending);
			return;
		}
		const later = this.queue.findIndex(
			(queued) =>
				queued.seq > prompt.seq && queued.item.id !== this.steerTarget,
		);
		this.queue.splice(later === -1 ? this.queue.length : later, 0, pending);
	}

	private fail(error: unknown): void {
		this.settleStarted(false);
		this.stopped = true;
		this.clearResumeTimer();
		const failedAtMs = this.now();
		const turn = this.currentTurn;
		const message = error instanceof Error ? error.message : String(error);
		this.failRunningTurn(message, failedAtMs);
		this.clearPending({ keepQueued: false });
		this.settleStranded();
		this.appendDurable({
			type: "item",
			item: {
				id: this.mintId(),
				kind: "notice",
				noticeKind: "error",
				text: message,
				startedAtMs: failedAtMs,
				completedAtMs: failedAtMs,
			},
			turnId: turn?.id ?? this.mintId(),
		});
		this.emitSession({ status: "dead" });
	}

	private interruptRunningTurn(atMs: number, error?: TurnError): void {
		const turn = this.currentTurn;
		if (turn?.status !== "running") return;
		this.currentTurn = {
			...turn,
			status: "interrupted",
			completedAtMs: atMs,
			...(error ? { error } : {}),
		};
		this.appendDurable({ type: "turn", turn: this.currentTurn });
		this.settleCheckpoint(turn.id);
	}

	private failRunningTurn(message: string, atMs: number): void {
		const turn = this.currentTurn;
		if (turn?.status !== "running") return;
		this.currentTurn = {
			...turn,
			status: "failed",
			error: { message, kind: "crashed" },
			completedAtMs: atMs,
		};
		this.appendDurable({ type: "turn", turn: this.currentTurn });
		this.settleCheckpoint(turn.id);
	}

	private settleStranded(stoppedTurn?: StoppedTurn): void {
		for (const envelope of this.options.journal.settleStranded(
			this.options.sessionId,
			{ atMs: this.now(), ...(stoppedTurn ? { stoppedTurn } : {}) },
		)) {
			this.options.publish(envelope);
		}
	}

	private discard(prompt: PendingPrompt): void {
		this.appendDurable({
			type: "item",
			item: { ...withoutQueued(prompt.item), discarded: true },
			turnId: prompt.turnId,
		});
	}

	private clearPending({ keepQueued }: { keepQueued: boolean }): void {
		const inFlight = this.inFlight();
		const pending = [
			...(inFlight?.item.queued ? [inFlight] : []),
			...this.pendingSteers,
			...this.queue,
		];
		this.queue.length = 0;
		this.pendingSteers.length = 0;
		this.awaitingTurn = null;
		this.capturing = null;
		this.steerTarget = null;
		if (!keepQueued) for (const prompt of pending) this.discard(prompt);
	}

	private requireQueuedIndex(itemId: string): number {
		const index = this.queue.findIndex((pending) => pending.item.id === itemId);
		if (index === -1) throw new Error(promptNotQueuedMessage(itemId));
		return index;
	}

	private deliverNextQueued(): void {
		if (this.waitingForShutdown) return;
		if (this.queuePaused || this.inFlight() || this.pendingSteers.length > 0)
			return;
		const next = this.queue.shift();
		if (!next) return;
		this.deliver(next);
	}

	private unpauseIfEmpty(): void {
		if (!this.queuePaused || this.queue.length > 0) return;
		this.queuePaused = false;
		this.emitSession({ queuePaused: false });
	}

	private emitSession(partial: Partial<SessionState>): void {
		const merged: SessionState = { ...this.sessionState, ...partial };
		if (merged.status === "dead") merged.queueControls = false;
		const status =
			this.hasPendingWork() &&
			sessionActivityStatus(merged) !== "awaiting_input"
				? "running"
				: merged.status;
		this.sessionState = sessionStateSchema.parse({ ...merged, status });
		this.appendDurable({ type: "session", session: this.sessionState });
	}

	private appendDurable(event: DurableEvent, handoff?: SessionHandoff): void {
		const startedAtMs =
			event.type === "item"
				? event.item.startedAtMs
				: event.type === "turn"
					? event.turn.startedAtMs
					: 0;
		this.latestStartMs = Math.max(this.latestStartMs, startedAtMs);
		this.options.publish(
			this.options.journal.appendEnvelope(
				this.options.sessionId,
				event,
				handoff,
			),
		);
	}

	private hasPendingWork(): boolean {
		return (
			(this.queue.length > 0 && !this.queuePaused) || this.inFlight() !== null
		);
	}

	private isBusy(): boolean {
		return (
			this.currentTurn?.status === "running" ||
			this.hasPendingWork() ||
			this.pendingSteers.length > 0 ||
			this.heldUntilStarted.length > 0
		);
	}

	private mintId(): string {
		return (this.options.mintId ?? randomUUID)();
	}

	private now(): number {
		return (this.options.now ?? Date.now)();
	}
}
