import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type {
	SessionClient,
	SessionStream,
	StreamStatus,
	Wait,
} from "../../client";
import {
	DEFAULT_BACKOFF_INITIAL_MS,
	DEFAULT_BACKOFF_MAX_MS,
} from "../../client";
import type { OutboxEntry, PromptSteer, SessionSnapshot } from "../../core";
import {
	emptySnapshot,
	hasOmittedBody,
	Outbox,
	reduceMany,
	snapshotFromOutline,
	withItemBodies,
} from "../../core";
import type {
	ControlGoalInput,
	UsageLimitAction,
} from "../../protocol/commands";
import type { Cursor } from "../../protocol/cursor";
import type { DeltaChannel, Envelope } from "../../protocol/envelope";
import { isDurableEnvelope, isResetEnvelope } from "../../protocol/envelope";
import type {
	Decision,
	ToolCall,
	UserContent,
	UserMessage,
} from "../../protocol/items";

import { newerThan } from "./utils/newerThan";
import {
	cachedSnapshot,
	cacheSnapshot,
	forgetSnapshot,
	primeSnapshot,
	takePrimedSnapshot,
} from "./utils/snapshotCache";

export type FrameScheduler = (flush: () => void) => () => void;

const defaultScheduler: FrameScheduler = (flush) => {
	const scope = globalThis as {
		requestAnimationFrame?: (callback: () => void) => number;
		cancelAnimationFrame?: (handle: number) => void;
	};
	if (typeof scope.requestAnimationFrame === "function") {
		const frame = scope.requestAnimationFrame(() => flush());
		return () => scope.cancelAnimationFrame?.(frame);
	}
	const timer = setTimeout(flush, 16);
	return () => clearTimeout(timer);
};

const defaultWait: Wait = (callback, delayMs) => {
	const timer = setTimeout(callback, delayMs);
	return () => clearTimeout(timer);
};

const SEED_TIMEOUT_MS = 10_000;
const MAX_HISTORY_ATTEMPTS = 8;
const MAX_BODIES_PER_REQUEST = 100;
const MAX_BODY_ATTEMPTS = 3;

function timedWith(wait: Wait) {
	return <T>(request: Promise<T>) =>
		new Promise<T>((resolve, reject) => {
			const cancelTimeout = wait(
				() => reject(new Error("timed out")),
				SEED_TIMEOUT_MS,
			);
			request.then(
				(value) => {
					cancelTimeout();
					resolve(value);
				},
				(error: unknown) => {
					cancelTimeout();
					reject(error);
				},
			);
		});
}

function withSessionRow(
	snapshot: SessionSnapshot,
	row: NonNullable<InitialLoad[0]["session"]>,
): SessionSnapshot {
	return {
		...snapshot,
		session: {
			...snapshot.session,
			status: row.status,
			harness: row.harness,
			...(row.title ? { title: row.title } : {}),
		},
	};
}

type Seed =
	| { kind: "outline"; snapshot: SessionSnapshot }
	| { kind: "page"; envelopes: Envelope[]; nextBefore: Cursor | null };

async function fetchSeed(
	client: SessionClient,
	pageSize: number | undefined,
	timed: <T>(request: Promise<T>) => Promise<T> = (request) => request,
): Promise<Seed | null> {
	try {
		const outline = await timed(client.getOutline());
		if (outline.ok) {
			return {
				kind: "outline",
				snapshot: snapshotFromOutline(outline.outline),
			};
		}
	} catch {}
	const page = await timed(client.getItems({ limit: pageSize })).catch(
		() => null,
	);
	if (!page?.ok) return null;
	return {
		kind: "page",
		envelopes: page.envelopes,
		nextBefore: page.nextBefore,
	};
}

export async function prefetchChatSession(
	client: SessionClient,
	pageSize?: number,
): Promise<boolean> {
	const seed = await fetchSeed(client, pageSize).catch(() => null);
	if (!seed) return false;
	if (seed.kind === "outline") {
		primeSnapshot(client.sessionId, seed.snapshot);
	} else {
		cacheSnapshot(
			client.sessionId,
			reduceMany(emptySnapshot(), seed.envelopes),
		);
	}
	return true;
}

type InitialLoad = [
	session: Awaited<ReturnType<SessionClient["getSession"]>>,
	seed: Seed | null,
];

function fetchInitialLoad(
	client: SessionClient,
	pageSize: number | undefined,
	timed: <T>(request: Promise<T>) => Promise<T> = (request) => request,
): Promise<InitialLoad> {
	return Promise.all([
		timed(client.getSession()),
		fetchSeed(client, pageSize, timed),
	]);
}

function withCachedBodies(seed: Seed, cached: SessionSnapshot): Seed {
	if (seed.kind !== "outline") return seed;
	const bodies = [...cached.items.values()].filter(({ item }) => {
		if (item.kind !== "tool_call" || hasOmittedBody(item)) return false;
		const fresh = seed.snapshot.items.get(item.id)?.item;
		return (
			fresh?.kind === "tool_call" &&
			(fresh as ToolCall).status !== "running" &&
			(fresh as ToolCall).status === (item as ToolCall).status
		);
	});
	if (bodies.length === 0) return seed;
	return {
		kind: "outline",
		snapshot: withItemBodies(seed.snapshot, bodies),
	};
}

export const DEFAULT_DELTAS: readonly DeltaChannel[] = [
	"text",
	"tool_input",
	"terminal",
	"background",
];

export type UseChatSessionOptions = {
	client: SessionClient;
	sendEnabled?: boolean;
	snapshotWorktree?: boolean;
	deltas?: readonly DeltaChannel[];
	pageSize?: number;
	scheduler?: FrameScheduler;
	wait?: Wait;
	/** Turning true cuts a waiting first-load retry short. */
	hostReady?: boolean;
	/** Takes the prompts the host has not taken when the session closes or its client changes. The callback of the latest render gets them. */
	onUnsent?: (entries: OutboxEntry[]) => void;
	/** A prompt is now the session's to send. */
	onPromptHeld?: (entry: OutboxEntry) => void;
	/**
	 * The session has no more to send the prompt: the host took it, or it left
	 * the outbox first. Also called after the session closes, for a request
	 * that was in flight.
	 */
	onPromptReleased?: (entry: OutboxEntry) => void;
};

export type ChatSessionStatus = "loading" | "ready";

export type ChatHistoryStatus = "loaded" | "retrying" | "failed";

type HistoryControl = {
	failed(): void;
	recovered(): void;
	retry(): void;
};

export type ChatSession = {
	snapshot: SessionSnapshot;
	status: ChatSessionStatus;
	connection: StreamStatus;
	/** How many times the stream opened again after a drop. */
	reconnects: number;
	history: ChatHistoryStatus;
	retryHistory(): void;
	outbox: OutboxEntry[];
	hasOlder: boolean;
	requestItemBodies(itemIds: readonly string[]): void;
	sendPrompt(
		content: UserContent[],
		steer?: PromptSteer,
		clientId?: string,
		commandId?: string,
	): OutboxEntry;
	retryPrompt(clientId: string): void;
	discardPrompt(clientId: string): void;
	loadOlder(): Promise<boolean>;
	removeQueuedPrompt(itemId: string): Promise<void>;
	steerQueuedPrompt(itemId: string): Promise<void>;
	updateQueuedPrompt(itemId: string, content: UserContent[]): Promise<void>;
	resumeQueue(): Promise<void>;
	respondToUsageLimit(action: UsageLimitAction): Promise<void>;
	cancelTurn(turnId: string, options?: { pauseQueue?: boolean }): Promise<void>;
	stopBackgroundTask(taskId: string): Promise<boolean>;
	controlGoal(action: ControlGoalInput["action"]): Promise<boolean>;
	respondToApproval(approvalId: string, decision: Decision): Promise<void>;
	setMode(modeId: string): Promise<void>;
	setConfigOption(
		configId: string,
		value: string,
		options?: { confirm?: boolean },
	): Promise<void>;
};

function confirmEchoes(outbox: Outbox, batch: readonly Envelope[]): void {
	for (const envelope of batch) {
		if (!isDurableEnvelope(envelope)) continue;
		if (envelope.event.type !== "item") continue;
		const item = envelope.event.item;
		if (item.kind !== "user_message") continue;
		const clientId = (item as UserMessage).clientId;
		if (clientId) outbox.confirm(clientId);
	}
}

export function useChatSession(options: UseChatSessionOptions): ChatSession {
	const client = options.client;
	const sendEnabled = options.sendEnabled ?? true;
	const sendEnabledRef = useRef(sendEnabled);
	sendEnabledRef.current = sendEnabled;
	const snapshotWorktreeRef = useRef(options.snapshotWorktree === true);
	snapshotWorktreeRef.current = options.snapshotWorktree === true;
	const pageSize = options.pageSize;
	const deltasKey = (options.deltas ?? DEFAULT_DELTAS).join(",");

	const [snapshot, setSnapshot] = useState<SessionSnapshot>(
		() => cachedSnapshot(client.sessionId) ?? emptySnapshot(),
	);
	const snapshotRef = useRef(snapshot);
	useLayoutEffect(() => {
		snapshotRef.current = snapshot;
	}, [snapshot]);
	const [status, setStatus] = useState<ChatSessionStatus>("loading");
	const [connection, setConnection] = useState<StreamStatus>("connecting");
	const [reconnects, setReconnects] = useState(0);
	const [history, setHistory] = useState<ChatHistoryStatus>("loaded");
	const [outboxEntries, setOutboxEntries] = useState<OutboxEntry[]>([]);
	const [hasOlder, setHasOlder] = useState(false);

	const schedulerRef = useRef(options.scheduler ?? defaultScheduler);
	schedulerRef.current = options.scheduler ?? defaultScheduler;
	const waitRef = useRef(options.wait ?? defaultWait);
	waitRef.current = options.wait ?? defaultWait;
	const retryNowRef = useRef<(() => void) | null>(null);
	useEffect(() => {
		if (options.hostReady) retryNowRef.current?.();
	}, [options.hostReady]);
	const connectedRef = useRef<SessionClient | null>(null);

	const pendingRef = useRef<Envelope[]>([]);
	const cancelFlushRef = useRef<(() => void) | null>(null);
	const nextBeforeRef = useRef<Cursor | null>(null);
	const resyncingRef = useRef(false);
	const resyncAgainRef = useRef(false);
	const resyncBufferRef = useRef<Envelope[] | null>(null);
	const clientRef = useRef(client);
	clientRef.current = client;
	const historyControlRef = useRef<HistoryControl | null>(null);
	const loadGenerationRef = useRef(0);

	const onPromptHeldRef = useRef(options.onPromptHeld);
	onPromptHeldRef.current = options.onPromptHeld;
	const onPromptReleasedRef = useRef(options.onPromptReleased);
	onPromptReleasedRef.current = options.onPromptReleased;
	const outbox = useMemo(
		() =>
			new Outbox({
				onHeld: (entry) => onPromptHeldRef.current?.(entry),
				onReleased: (entry) => onPromptReleasedRef.current?.(entry),
				canSend: () =>
					sendEnabledRef.current &&
					connectedRef.current === client &&
					clientRef.current === client,
				send: (entry) =>
					client.prompt({
						commandId: entry.commandId,
						clientId: entry.clientId,
						content: entry.content,
						...(entry.steer ? { steer: entry.steer } : {}),
						...(snapshotWorktreeRef.current ? { snapshotWorktree: true } : {}),
					}),
			}),
		[client],
	);

	useEffect(() => {
		setOutboxEntries(outbox.snapshot());
		return outbox.subscribe(() => setOutboxEntries(outbox.snapshot()));
	}, [outbox]);

	const onUnsentRef = useRef(options.onUnsent);
	onUnsentRef.current = options.onUnsent;
	useEffect(
		() => () => {
			if (onUnsentRef.current)
				outbox.abandon((entries) => onUnsentRef.current?.(entries));
		},
		[outbox],
	);

	useEffect(() => {
		if (connection === "open" && sendEnabled) void outbox.flush();
	}, [connection, outbox, sendEnabled]);

	const commit = useCallback(() => {
		cancelFlushRef.current = null;
		const batch = pendingRef.current;
		pendingRef.current = [];
		if (batch.length === 0) return;
		confirmEchoes(outbox, batch);
		resyncBufferRef.current?.push(...batch);
		setSnapshot((prev) => reduceMany(prev, batch));
	}, [outbox]);

	const enqueue = useCallback(
		(envelope: Envelope) => {
			pendingRef.current.push(envelope);
			if (!cancelFlushRef.current) {
				cancelFlushRef.current = schedulerRef.current(commit);
			}
		},
		[commit],
	);

	const requestedBodiesRef = useRef(new Set<string>());
	const bodyQueueRef = useRef<string[]>([]);
	const bodyFlushRef = useRef(false);
	const bodyAttemptsRef = useRef(new Map<string, number>());
	const failedBodiesRef = useRef(new Set<string>());
	const seedGenerationRef = useRef(0);
	const requestItemBodiesRef = useRef<(itemIds: readonly string[]) => void>(
		() => {},
	);

	const requestItemBodies = useCallback(
		(itemIds: readonly string[]) => {
			for (const id of itemIds) {
				if (requestedBodiesRef.current.has(id)) continue;
				requestedBodiesRef.current.add(id);
				failedBodiesRef.current.delete(id);
				bodyQueueRef.current.push(id);
			}
			if (bodyFlushRef.current || bodyQueueRef.current.length === 0) return;
			bodyFlushRef.current = true;
			queueMicrotask(() => {
				bodyFlushRef.current = false;
				const queued = bodyQueueRef.current;
				bodyQueueRef.current = [];
				const generation = seedGenerationRef.current;
				const current = () =>
					clientRef.current === client &&
					seedGenerationRef.current === generation;
				for (let i = 0; i < queued.length; i += MAX_BODIES_PER_REQUEST) {
					const chunk = queued.slice(i, i + MAX_BODIES_PER_REQUEST);
					const retry = () => {
						if (!current()) return;
						const again: string[] = [];
						for (const id of chunk) {
							requestedBodiesRef.current.delete(id);
							const attempts = (bodyAttemptsRef.current.get(id) ?? 0) + 1;
							if (attempts < MAX_BODY_ATTEMPTS) {
								bodyAttemptsRef.current.set(id, attempts);
								again.push(id);
							} else {
								bodyAttemptsRef.current.delete(id);
								failedBodiesRef.current.add(id);
							}
						}
						if (again.length === 0) return;
						const attempt = bodyAttemptsRef.current.get(again[0] ?? "") ?? 1;
						waitRef.current(
							() => {
								if (current()) requestItemBodiesRef.current(again);
							},
							DEFAULT_BACKOFF_INITIAL_MS * 2 ** attempt,
						);
					};
					client.getItemBodies(chunk).then((result) => {
						if (!current()) return;
						if (!result.ok) return retry();
						setSnapshot((prev) => withItemBodies(prev, result.items));
					}, retry);
				}
			});
		},
		[client],
	);
	requestItemBodiesRef.current = requestItemBodies;

	const applySeed = useCallback(
		(seed: Seed, merge: boolean, arrived: readonly Envelope[] = []) => {
			const requested = [
				...requestedBodiesRef.current,
				...failedBodiesRef.current,
			];
			requestedBodiesRef.current = new Set();
			failedBodiesRef.current = new Set();
			bodyAttemptsRef.current = new Map();
			seedGenerationRef.current += 1;
			if (seed.kind === "outline") {
				nextBeforeRef.current = null;
				setHasOlder(false);
				const seeded = reduceMany(
					seed.snapshot,
					newerThan(seed.snapshot, arrived),
				);
				setSnapshot(seeded);
				const stillOmitted = requested.filter((id) => {
					const stored = seeded.items.get(id);
					return stored !== undefined && hasOmittedBody(stored.item);
				});
				if (stillOmitted.length > 0) {
					requestItemBodiesRef.current(stillOmitted);
				}
				return seeded;
			}
			nextBeforeRef.current = seed.nextBefore;
			setHasOlder(seed.nextBefore !== null);
			const first = seed.envelopes.find(isDurableEnvelope);
			const apply = (prev: SessionSnapshot) =>
				reduceMany(
					{
						...(first && prev.cursor && prev.cursor.epoch !== first.cursor.epoch
							? emptySnapshot()
							: prev),
						cursor: null,
						pendingReset: null,
					},
					seed.envelopes,
				);
			if (merge) {
				setSnapshot(apply);
				return null;
			}
			const seeded = apply(emptySnapshot());
			setSnapshot(seeded);
			return seeded;
		},
		[],
	);

	const resync = useCallback(
		async (afterReset = false): Promise<boolean> => {
			if (resyncingRef.current) {
				if (afterReset) resyncAgainRef.current = true;
				return false;
			}
			resyncingRef.current = true;
			const generation = loadGenerationRef.current;
			try {
				do {
					resyncAgainRef.current = false;
					resyncBufferRef.current = [];
					const seed = await fetchSeed(
						client,
						pageSize,
						timedWith(waitRef.current),
					).catch(() => null);
					if (
						clientRef.current !== client ||
						loadGenerationRef.current !== generation
					) {
						return false;
					}
					if (!seed) {
						historyControlRef.current?.failed();
						return false;
					}
					const seeded = applySeed(seed, true, resyncBufferRef.current);
					if (seeded?.pendingReset) resyncAgainRef.current = true;
				} while (resyncAgainRef.current);
				historyControlRef.current?.recovered();
				return true;
			} finally {
				resyncingRef.current = false;
				resyncBufferRef.current = null;
			}
		},
		[client, pageSize, applySeed],
	);

	useEffect(() => {
		if (snapshot.pendingReset) void resync();
	}, [snapshot.pendingReset, resync]);

	useEffect(() => {
		let cancelled = false;
		let stream: SessionStream | null = null;
		const deltas = deltasKey ? (deltasKey.split(",") as DeltaChannel[]) : [];

		setStatus("loading");
		setHistory("loaded");
		setConnection("connecting");
		loadGenerationRef.current += 1;
		const primed = takePrimedSnapshot(client.sessionId);
		const cached = cachedSnapshot(client.sessionId);
		setSnapshot(cached ?? emptySnapshot());
		setHasOlder(false);
		let loaded = false;
		nextBeforeRef.current = null;
		pendingRef.current = [];

		let cancelRetry: (() => void) | null = null;
		const backoffMs = (attempt: number) =>
			Math.min(
				DEFAULT_BACKOFF_INITIAL_MS * 2 ** attempt,
				DEFAULT_BACKOFF_MAX_MS,
			);
		let retryAttempt: number | null = null;
		let readyWhileLoading = false;
		const retry = (attempt: number) => {
			if (readyWhileLoading) {
				readyWhileLoading = false;
				void seed(attempt + 1);
				return;
			}
			retryAttempt = attempt;
			cancelRetry = waitRef.current(retryNow, backoffMs(attempt));
		};
		const retryNow = () => {
			if (cancelled) return;
			if (retryAttempt === null) {
				readyWhileLoading = true;
				return;
			}
			const attempt = retryAttempt;
			retryAttempt = null;
			cancelRetry?.();
			cancelRetry = null;
			void seed(attempt + 1);
		};
		retryNowRef.current = retryNow;
		let historyAttempts = 0;
		let historyScheduled = false;
		const scheduleHistory = () => {
			if (cancelled || historyScheduled) return;
			if (historyAttempts >= MAX_HISTORY_ATTEMPTS) {
				setHistory("failed");
				return;
			}
			historyScheduled = true;
			setHistory("retrying");
			cancelRetry = waitRef.current(() => {
				cancelRetry = null;
				historyScheduled = false;
				void resync();
			}, backoffMs(historyAttempts++));
		};
		const historyControl: HistoryControl = {
			failed: scheduleHistory,
			recovered: () => {
				if (cancelled) return;
				if (historyScheduled) {
					cancelRetry?.();
					cancelRetry = null;
					historyScheduled = false;
				}
				historyAttempts = 0;
				loaded = true;
				setHistory("loaded");
			},
			retry: () => {
				if (cancelled || historyScheduled) return;
				if (retryAttempt !== null) {
					retryNow();
					return;
				}
				historyAttempts = 0;
				setHistory("retrying");
				void resync();
			},
		};
		historyControlRef.current = historyControl;

		const timed = timedWith(waitRef.current);

		const seed = async (attempt: number) => {
			let session: InitialLoad[0];
			let seed: InitialLoad[1];
			try {
				[session, seed] = await fetchInitialLoad(client, pageSize, timed);
			} catch {
				if (cancelled) return;
				setConnection("closed");
				retry(attempt);
				return;
			}
			if (cancelled) return;
			let seeded: SessionSnapshot | null = null;
			if (seed) {
				seeded = applySeed(
					cached ? withCachedBodies(seed, cached) : seed,
					false,
				);
			} else if (!session.session) {
				forgetSnapshot(client.sessionId);
				setSnapshot(emptySnapshot());
			} else {
				const row = session.session;
				const otherEpoch =
					cached?.cursor != null && cached.cursor.epoch !== row.epoch;
				if (otherEpoch) forgetSnapshot(client.sessionId);
				setSnapshot((prev) =>
					withSessionRow(otherEpoch ? emptySnapshot() : prev, row),
				);
			}
			loaded = seed !== null;
			setStatus("ready");
			subscribe(seeded?.cursor ?? session.cursor);
			if (!seed && session.session) scheduleHistory();
		};
		let opened = false;
		const subscribe = (since: Cursor | null) => {
			stream = client.subscribe({
				deltas,
				since,
				onEnvelope: (envelope) => {
					if (!isResetEnvelope(envelope)) enqueue(envelope);
				},
				onReset: () => {
					void resync(true);
				},
				onStatusChange: (next) => {
					if (cancelled) return;
					connectedRef.current = next === "open" ? client : null;
					setConnection(next);
					if (next === "open") {
						if (opened) setReconnects((count) => count + 1);
						opened = true;
						requestItemBodiesRef.current([...failedBodiesRef.current]);
					}
				},
			});
		};
		if (primed) {
			const seeded = applySeed({ kind: "outline", snapshot: primed }, false);
			loaded = true;
			setStatus("ready");
			subscribe(seeded?.cursor ?? null);
		} else {
			void seed(0);
		}

		return () => {
			if (historyControlRef.current === historyControl) {
				historyControlRef.current = null;
			}
			loadGenerationRef.current += 1;
			if (loaded && !snapshotRef.current.pendingReset) {
				cacheSnapshot(client.sessionId, snapshotRef.current);
			}
			cancelled = true;
			if (retryNowRef.current === retryNow) retryNowRef.current = null;
			if (connectedRef.current === client) connectedRef.current = null;
			seedGenerationRef.current += 1;
			cancelRetry?.();
			cancelFlushRef.current?.();
			cancelFlushRef.current = null;
			pendingRef.current = [];
			stream?.close();
		};
	}, [client, deltasKey, pageSize, enqueue, resync, applySeed]);

	const sendPrompt = useCallback(
		(
			content: UserContent[],
			steer?: PromptSteer,
			clientId?: string,
			commandId?: string,
		) => {
			const entry = outbox.enqueue(content, steer, clientId, commandId);
			void outbox.flush();
			return entry;
		},
		[outbox],
	);

	const retryPrompt = useCallback(
		(clientId: string) => {
			outbox.retry(clientId);
			void outbox.flush();
		},
		[outbox],
	);

	const discardPrompt = useCallback(
		(clientId: string) => {
			outbox.discard(clientId);
		},
		[outbox],
	);

	const loadOlder = useCallback(async () => {
		const before = nextBeforeRef.current;
		if (!before) return true;
		nextBeforeRef.current = null;
		const page = await client
			.getItems({ before, limit: pageSize })
			.catch(() => null);
		if (clientRef.current !== client) return true;
		if (!page?.ok) {
			nextBeforeRef.current = before;
			return false;
		}
		nextBeforeRef.current = page.nextBefore;
		setHasOlder(page.nextBefore !== null);
		setSnapshot((prev) => {
			const older = reduceMany(emptySnapshot(), page.envelopes);
			return {
				...prev,
				turns: new Map([...older.turns, ...prev.turns]),
				items: new Map([...older.items, ...prev.items]),
			};
		});
		return true;
	}, [client, pageSize]);

	const removeQueuedPrompt = useCallback(
		(itemId: string) => client.removeQueuedPrompt(itemId),
		[client],
	);
	const steerQueuedPrompt = useCallback(
		(itemId: string) => client.steerQueuedPrompt(itemId),
		[client],
	);
	const updateQueuedPrompt = useCallback(
		(itemId: string, content: UserContent[]) =>
			client.updateQueuedPrompt(itemId, content),
		[client],
	);

	const resumeQueue = useCallback(() => client.resumeQueue(), [client]);
	const respondToUsageLimit = useCallback(
		(action: UsageLimitAction) => client.respondToUsageLimit(action),
		[client],
	);

	const cancelTurn = useCallback(
		(turnId: string, options?: { pauseQueue?: boolean }) =>
			client.cancelTurn(turnId, options),
		[client],
	);
	const stopBackgroundTask = useCallback(
		(taskId: string) => client.stopBackgroundTask(taskId),
		[client],
	);
	const controlGoal = useCallback(
		(action: ControlGoalInput["action"]) => client.controlGoal(action),
		[client],
	);
	const respondToApproval = useCallback(
		(approvalId: string, decision: Decision) =>
			client.respondToApproval(approvalId, decision),
		[client],
	);
	const setMode = useCallback(
		(modeId: string) => client.setMode(modeId),
		[client],
	);

	const retryHistory = useCallback(() => {
		historyControlRef.current?.retry();
	}, []);

	const setConfigOption = useCallback(
		(configId: string, value: string, options?: { confirm?: boolean }) =>
			client.setConfigOption(configId, value, options),
		[client],
	);

	return {
		snapshot,
		status,
		connection,
		reconnects,
		history,
		retryHistory,
		outbox: outboxEntries,
		hasOlder,
		requestItemBodies,
		sendPrompt,
		retryPrompt,
		discardPrompt,
		loadOlder,
		removeQueuedPrompt,
		steerQueuedPrompt,
		updateQueuedPrompt,
		resumeQueue,
		respondToUsageLimit,
		cancelTurn,
		stopBackgroundTask,
		controlGoal,
		respondToApproval,
		setMode,
		setConfigOption,
	};
}
