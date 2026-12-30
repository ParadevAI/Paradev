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
const ASK_SESSION_AFTER_MS = 5_000;
/** A replay resends full tool bodies and old versions, so past this size a full seed is the cheaper read. */
export const MAX_REPLAY_CHARS = 200_000;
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
	row: NonNullable<SessionAnswer["session"]>,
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

type Timed = <T>(request: Promise<T>) => Promise<T>;

const untimed: Timed = (request) => request;

async function fetchOutline(
	client: SessionClient,
	timed: Timed,
): Promise<Extract<Seed, { kind: "outline" }> | null> {
	const outline = await timed(client.getOutline()).catch(() => null);
	if (!outline?.ok) return null;
	return { kind: "outline", snapshot: snapshotFromOutline(outline.outline) };
}

async function fetchPage(
	client: SessionClient,
	pageSize: number | undefined,
	timed: Timed,
): Promise<Seed | null> {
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

async function fetchSeed(
	client: SessionClient,
	pageSize: number | undefined,
	timed: Timed = untimed,
): Promise<Seed | null> {
	return (
		(await fetchOutline(client, timed)) ?? fetchPage(client, pageSize, timed)
	);
}

/** Without its cursor, a transcript with a gap is painted on the next open but fetched whole again. */
function cacheTranscript(
	sessionId: string,
	snapshot: SessionSnapshot,
	complete: boolean,
): void {
	cacheSnapshot(sessionId, complete ? snapshot : { ...snapshot, cursor: null });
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
		cacheTranscript(
			client.sessionId,
			reduceMany(emptySnapshot(), seed.envelopes),
			seed.nextBefore === null,
		);
	}
	return true;
}

type SessionAnswer = Awaited<ReturnType<SessionClient["getSession"]>>;

type InitialLoad =
	| { seed: Seed; answer: null }
	| { seed: Seed | null; answer: SessionAnswer };

/**
 * The outline carries the session's state and cursor, so the session is asked
 * only when the outline fails or is slow: its answer tells a slow outline from
 * a host that is gone, which rejects.
 */
async function fetchInitialLoad({
	client,
	pageSize,
	wait,
	askSessionAfterMs,
	cancelled,
	hostTurnedReady,
}: {
	client: SessionClient;
	pageSize: number | undefined;
	wait: Wait;
	askSessionAfterMs: number;
	cancelled: () => boolean;
	hostTurnedReady: () => boolean;
}): Promise<InitialLoad> {
	const timed = timedWith(wait);
	let hostFailed: (cause: unknown) => void = () => {};
	const hostGone = new Promise<never>((_, reject) => {
		hostFailed = reject;
	});
	hostGone.catch(() => {});
	let answered = false;
	let asked: Promise<SessionAnswer> | null = null;
	const askSession = () => {
		if (!asked) {
			asked = client.getSession();
			asked.then(() => {
				answered = true;
			}, hostFailed);
		}
		return asked;
	};
	const cancelAsk = wait(() => {
		if (!cancelled()) void askSession();
	}, askSessionAfterMs);
	const cancelDeadline = wait(() => {
		if (!answered) hostFailed(new Error("timed out"));
	}, SEED_TIMEOUT_MS);
	try {
		const outline = await Promise.race([fetchOutline(client, timed), hostGone]);
		if (outline?.snapshot.cursor) return { seed: outline, answer: null };
		if (!outline && hostTurnedReady()) throw new Error("host turned ready");
		const [answer, seed] = await Promise.all([
			Promise.race([askSession(), hostGone]),
			outline ?? fetchPage(client, pageSize, timed),
		]);
		return { seed, answer };
	} finally {
		cancelAsk();
		cancelDeadline();
	}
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
	history: ChatHistoryStatus;
	retryHistory(): void;
	outbox: OutboxEntry[];
	hasOlder: boolean;
	requestItemBodies(itemIds: readonly string[]): void;
	sendPrompt(
		content: UserContent[],
		steer?: PromptSteer,
		clientId?: string,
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

function confirmSeeded(outbox: Outbox, snapshot: SessionSnapshot): void {
	for (const { item } of snapshot.items.values()) {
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
	const [history, setHistory] = useState<ChatHistoryStatus>("loaded");
	const [outboxEntries, setOutboxEntries] = useState<OutboxEntry[]>([]);
	const [hasOlder, setHasOlder] = useState(false);
	const hasOlderRef = useRef(hasOlder);
	useLayoutEffect(() => {
		hasOlderRef.current = hasOlder;
	}, [hasOlder]);

	const schedulerRef = useRef(options.scheduler ?? defaultScheduler);
	schedulerRef.current = options.scheduler ?? defaultScheduler;
	const waitRef = useRef(options.wait ?? defaultWait);
	waitRef.current = options.wait ?? defaultWait;
	const hostTurnedReadyRef = useRef<(() => void) | null>(null);
	useEffect(() => {
		if (options.hostReady) hostTurnedReadyRef.current?.();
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

	const outbox = useMemo(
		() =>
			new Outbox({
				canSend: () =>
					sendEnabledRef.current &&
					connectedRef.current === client &&
					clientRef.current === client,
				send: async (entry) => {
					await client.prompt({
						commandId: entry.commandId,
						clientId: entry.clientId,
						content: entry.content,
						...(entry.steer ? { steer: entry.steer } : {}),
						...(snapshotWorktreeRef.current ? { snapshotWorktree: true } : {}),
					});
				},
			}),
		[client],
	);

	useEffect(() => {
		setOutboxEntries(outbox.snapshot());
		return outbox.subscribe(() => setOutboxEntries(outbox.snapshot()));
	}, [outbox]);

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
	const seedGenerationRef = useRef(0);
	const requestItemBodiesRef = useRef<(itemIds: readonly string[]) => void>(
		() => {},
	);

	const requestItemBodies = useCallback(
		(itemIds: readonly string[]) => {
			for (const id of itemIds) {
				if (requestedBodiesRef.current.has(id)) continue;
				requestedBodiesRef.current.add(id);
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
							bodyAttemptsRef.current.set(id, attempts);
							if (attempts < MAX_BODY_ATTEMPTS) again.push(id);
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

	const retryFailedBodies = useCallback(() => {
		const failed = [...bodyAttemptsRef.current]
			.filter(([, attempts]) => attempts >= MAX_BODY_ATTEMPTS)
			.map(([id]) => id);
		bodyAttemptsRef.current = new Map();
		requestItemBodiesRef.current(failed);
	}, []);

	const applySeed = useCallback(
		(seed: Seed, merge: boolean, arrived: readonly Envelope[] = []) => {
			const requested = requestedBodiesRef.current;
			requestedBodiesRef.current = new Set();
			bodyQueueRef.current = [];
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
				const stillOmitted = [...requested].filter((id) => {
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
		let missedEvents = false;
		let resumeFrom = cached?.cursor ?? null;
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
				load(0);
				return;
			}
			retryAttempt = attempt;
			cancelRetry = waitRef.current(() => {
				retryAttempt = null;
				cancelRetry = null;
				if (!cancelled) load(attempt + 1);
			}, backoffMs(attempt));
		};
		const hostTurnedReady = () => {
			if (cancelled) return;
			if (retryAttempt === null) {
				readyWhileLoading = true;
				return;
			}
			retryAttempt = null;
			cancelRetry?.();
			cancelRetry = null;
			load(0);
		};
		hostTurnedReadyRef.current = hostTurnedReady;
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
				missedEvents = false;
				setHistory("loaded");
			},
			retry: () => {
				if (cancelled || historyScheduled) return;
				historyAttempts = 0;
				setHistory("retrying");
				void resync();
			},
		};
		historyControlRef.current = historyControl;

		const load = (attempt: number) => {
			readyWhileLoading = false;
			// Every second attempt is a full seed: a host whose stream does not open still loads over HTTP.
			if (resumeFrom && attempt % 2 === 0) catchUp(resumeFrom, attempt);
			else void seed(attempt);
		};

		const seed = async (attempt: number) => {
			let initial: InitialLoad;
			try {
				initial = await fetchInitialLoad({
					client,
					pageSize,
					wait: waitRef.current,
					askSessionAfterMs: attempt === 0 ? ASK_SESSION_AFTER_MS : 0,
					cancelled: () => cancelled,
					hostTurnedReady: () => readyWhileLoading,
				});
			} catch {
				if (cancelled) return;
				setConnection("closed");
				retry(attempt);
				return;
			}
			if (cancelled) return;
			const { seed, answer } = initial;
			let seeded: SessionSnapshot | null = null;
			if (seed) {
				seeded = applySeed(
					cached ? withCachedBodies(seed, cached) : seed,
					false,
				);
				if (seeded) confirmSeeded(outbox, seeded);
			} else if (!answer?.session) {
				forgetSnapshot(client.sessionId);
				setSnapshot(emptySnapshot());
			} else {
				const row = answer.session;
				const otherEpoch =
					cached?.cursor != null && cached.cursor.epoch !== row.epoch;
				if (otherEpoch) forgetSnapshot(client.sessionId);
				setSnapshot((prev) =>
					withSessionRow(otherEpoch ? emptySnapshot() : prev, row),
				);
			}
			loaded = seed !== null;
			setStatus("ready");
			subscribe(seeded?.cursor ?? answer?.cursor ?? null);
			if (!seed && answer?.session) scheduleHistory();
		};

		const onEnvelope = (envelope: Envelope) => {
			if (!isResetEnvelope(envelope)) enqueue(envelope);
		};
		const onReset = () => {
			missedEvents = true;
			void resync(true);
		};
		const onStatusChange = (next: StreamStatus) => {
			if (cancelled) return;
			connectedRef.current = next === "open" ? client : null;
			setConnection(next);
		};
		const subscribe = (since: Cursor | null) => {
			stream = client.subscribe({
				deltas,
				since,
				onEnvelope,
				onReset,
				onStatusChange,
			});
		};

		let cancelDialTimeout: (() => void) | null = null;
		const catchUp = (since: Cursor, attempt: number) => {
			let phase: "dialing" | "answering" | "streaming" | "ended" = "dialing";
			let openedAt = 0;
			let replayedChars = 0;
			const end = () => {
				phase = "ended";
				cancelDialTimeout?.();
				cancelDialTimeout = null;
				connectedRef.current = null;
				stream?.close();
				stream = null;
			};
			const dialFailed = () => {
				if (cancelled || phase !== "dialing") return;
				end();
				setConnection("closed");
				retry(attempt);
			};
			const seedInFull = () => {
				end();
				cancelFlushRef.current?.();
				cancelFlushRef.current = null;
				pendingRef.current = [];
				resumeFrom = null;
				loaded = false;
				setStatus("loading");
				setConnection("connecting");
				load(0);
			};
			cancelDialTimeout = waitRef.current(dialFailed, SEED_TIMEOUT_MS);
			stream = client.subscribe({
				deltas,
				since,
				onEnvelope: (envelope) => {
					if (phase === "ended" || isResetEnvelope(envelope)) return;
					phase = "streaming";
					if (isDurableEnvelope(envelope) && envelope.ts <= openedAt) {
						replayedChars += JSON.stringify(envelope).length;
						if (replayedChars > MAX_REPLAY_CHARS) {
							seedInFull();
							return;
						}
					}
					onEnvelope(envelope);
				},
				onReset: () => {
					if (phase === "answering") seedInFull();
					else onReset();
				},
				onStatusChange: (next) => {
					if (cancelled || phase === "ended") return;
					if (phase === "dialing" && next === "closed") {
						dialFailed();
						return;
					}
					if (phase === "dialing" && next === "open") {
						phase = "answering";
						openedAt = Date.now();
						cancelDialTimeout?.();
						cancelDialTimeout = null;
						loaded = true;
						// The deltas missed since the cursor are gone, so live text cannot continue.
						setSnapshot((prev) => ({ ...prev, liveStreams: new Map() }));
						retryFailedBodies();
						setStatus("ready");
					}
					onStatusChange(next);
				},
			});
		};

		if (primed) {
			const seeded = applySeed({ kind: "outline", snapshot: primed }, false);
			loaded = true;
			setStatus("ready");
			subscribe(seeded?.cursor ?? null);
		} else {
			if (cached && resumeFrom) {
				applySeed({ kind: "outline", snapshot: cached }, false);
			}
			load(0);
		}

		return () => {
			if (historyControlRef.current === historyControl) {
				historyControlRef.current = null;
			}
			loadGenerationRef.current += 1;
			if (loaded && !snapshotRef.current.pendingReset) {
				cacheTranscript(
					client.sessionId,
					snapshotRef.current,
					!missedEvents && !hasOlderRef.current,
				);
			}
			cancelled = true;
			if (hostTurnedReadyRef.current === hostTurnedReady) {
				hostTurnedReadyRef.current = null;
			}
			if (connectedRef.current === client) connectedRef.current = null;
			seedGenerationRef.current += 1;
			cancelRetry?.();
			cancelDialTimeout?.();
			cancelFlushRef.current?.();
			cancelFlushRef.current = null;
			pendingRef.current = [];
			stream?.close();
		};
	}, [
		client,
		deltasKey,
		pageSize,
		enqueue,
		resync,
		applySeed,
		outbox,
		retryFailedBodies,
	]);

	const sendPrompt = useCallback(
		(content: UserContent[], steer?: PromptSteer, clientId?: string) => {
			const entry = outbox.enqueue(content, steer, clientId);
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
		const page = await client.getItems({ before, limit: pageSize });
		if (clientRef.current !== client) return true;
		if (!page.ok) {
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
