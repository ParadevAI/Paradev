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
import { isAfter, sameEpoch } from "../../protocol/cursor";
import type {
	DeltaChannel,
	DurableEnvelope,
	Envelope,
} from "../../protocol/envelope";
import { isDurableEnvelope, isResetEnvelope } from "../../protocol/envelope";
import type {
	Decision,
	ToolCall,
	UserContent,
	UserMessage,
} from "../../protocol/items";

import { newerThan } from "./utils/newerThan";
import { registerOpenSnapshot } from "./utils/openSnapshots";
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
/** The page the host itself sends a client that has no cursor. Behind by more, the outline is the smaller read. */
export const MAX_MISSED_EVENTS = 200;
const MAX_HISTORY_ATTEMPTS = 8;
const MAX_BODIES_PER_REQUEST = 100;
const MAX_BODY_ATTEMPTS = 3;

class TimedOutError extends Error {}

function timedWith(wait: Wait) {
	return <T>(request: Promise<T>) =>
		new Promise<T>((resolve, reject) => {
			const cancelTimeout = wait(
				() => reject(new TimedOutError("timed out")),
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
	| { kind: "whole"; snapshot: SessionSnapshot }
	| { kind: "page"; envelopes: Envelope[]; nextBefore: Cursor | null };

type Timed = <T>(request: Promise<T>) => Promise<T>;

const untimed: Timed = (request) => request;

type WholeSeed = Extract<Seed, { kind: "whole" }>;

async function fetchOutline(
	client: SessionClient,
	timed: Timed,
): Promise<WholeSeed | null> {
	const outline = await timed(client.getOutline()).catch(() => null);
	if (!outline?.ok) return null;
	return { kind: "whole", snapshot: snapshotFromOutline(outline.outline) };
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
	timed: Timed,
): Promise<Seed | null> {
	return (
		(await fetchOutline(client, timed)) ?? fetchPage(client, pageSize, timed)
	);
}

/**
 * The cached transcript with every event up to the host's head, or null when
 * it cannot be continued. It reads pages, not the stream: both leave out a
 * subagent's own events, but only a page says how far back it reached.
 */
async function fetchMissed(
	client: SessionClient,
	cached: SessionSnapshot,
	head: Cursor | null,
	timed: Timed,
): Promise<WholeSeed | null> {
	const from = cached.cursor;
	if (!from || !head || !sameEpoch(from, head)) return null;
	let missing = head.seq - from.seq;
	if (missing < 0 || missing > MAX_MISSED_EVENTS) return null;
	let missed: DurableEnvelope[] = [];
	let before: Cursor | undefined;
	while (missing > 0) {
		const page = await timed(client.getItems({ before, limit: missing })).catch(
			() => null,
		);
		if (!page?.ok) return null;
		if (page.envelopes.some(({ cursor }) => !sameEpoch(cursor, from))) {
			return null;
		}
		missed = [...page.envelopes, ...missed];
		if (!page.nextBefore) break;
		before = page.nextBefore;
		missing = before.seq - from.seq - 1;
	}
	const snapshot = reduceMany({ ...cached, liveStreams: new Map() }, missed);
	const reached = snapshot.cursor ?? from;
	return {
		kind: "whole",
		snapshot: { ...snapshot, cursor: isAfter(head, reached) ? head : reached },
	};
}

/** The next open continues from the cursor, so a transcript with a gap is kept without one. */
function cacheTranscript(
	sessionId: string,
	snapshot: SessionSnapshot,
	complete: boolean,
): void {
	cacheSnapshot(sessionId, complete ? snapshot : { ...snapshot, cursor: null });
}

type Prefetch = {
	outline: Promise<WholeSeed | null>;
	cached: Promise<boolean>;
};

const prefetches = new Map<string, Prefetch>();

/** Loads a chat before it mounts. While that is under way, a second call and the mounting chat join it. */
export function prefetchChatSession(
	client: SessionClient,
	pageSize?: number,
): Promise<boolean> {
	const { sessionId } = client;
	const underWay = prefetches.get(sessionId);
	if (underWay) return underWay.cached;
	const outline = fetchOutline(client, untimed);
	const prefetch: Prefetch = {
		outline,
		cached: cachePrefetched(client, outline, pageSize).finally(() => {
			if (prefetches.get(sessionId) === prefetch) prefetches.delete(sessionId);
		}),
	};
	prefetches.set(sessionId, prefetch);
	return prefetch.cached;
}

async function cachePrefetched(
	client: SessionClient,
	outline: Promise<WholeSeed | null>,
	pageSize: number | undefined,
): Promise<boolean> {
	const seed = await outline
		.then((whole) => whole ?? fetchPage(client, pageSize, untimed))
		.catch(() => null);
	if (!seed) return false;
	if (seed.kind === "whole") {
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

/** Joins a prefetch only once, so a retry does not wait for a read that hangs. */
async function fetchFirstOutline(
	client: SessionClient,
	timed: Timed,
): Promise<WholeSeed | null> {
	const prefetch = prefetches.get(client.sessionId);
	if (!prefetch) return fetchOutline(client, timed);
	prefetches.delete(client.sessionId);
	return timed(
		prefetch.outline.then(
			(outline) => outline ?? fetchOutline(client, untimed),
		),
	).catch(() => null);
}

export type SessionAnswer = Awaited<ReturnType<SessionClient["getSession"]>>;

type InitialLoad =
	| { seed: Seed; answer: null }
	| { seed: Seed | null; answer: SessionAnswer };

/** Rejects when the host does not answer for the session, however slow the outline is. */
async function fetchInitialLoad({
	client,
	readSession,
	cached,
	pageSize,
	timed,
}: {
	client: SessionClient;
	readSession: () => Promise<SessionAnswer>;
	cached: SessionSnapshot | undefined;
	pageSize: number | undefined;
	timed: Timed;
}): Promise<InitialLoad> {
	const session = timed(readSession());
	if (cached?.cursor) {
		const answer = await session;
		const seed = await fetchMissed(client, cached, answer.cursor, timed);
		if (seed) return { seed, answer };
	}
	const outlined = fetchFirstOutline(client, timed);
	const outline = await Promise.race([outlined, session.then(() => outlined)]);
	if (outline?.snapshot.cursor) return { seed: outline, answer: null };
	const [answer, seed] = await Promise.all([
		session,
		outline ?? fetchPage(client, pageSize, timed),
	]);
	return { seed, answer };
}

function withCachedBodies(seed: Seed, cached: SessionSnapshot): Seed {
	if (seed.kind !== "whole") return seed;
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
		kind: "whole",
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
	/** Set when the caller reads the session too, so that both share one request. */
	readSession?: () => Promise<SessionAnswer>;
};

export type ChatSessionStatus = "loading" | "ready";

export type ChatHistoryStatus = "loaded" | "retrying" | "failed";

/** Whose transcript the snapshot is, once it has loaded. State, so that it commits together with the snapshot. */
type Loaded = { client: SessionClient; missedEvents: boolean };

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
	/** Tries to load the chat since it was opened, also the ones that failed. */
	loadAttempts: number;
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

/** The stream can be behind an outline read during it, and its older events would undo the newer ones. */
function withoutCovered(
	covered: Cursor | null,
	batch: readonly Envelope[],
): Envelope[] {
	return batch.filter(
		(envelope) =>
			!covered ||
			!isDurableEnvelope(envelope) ||
			!sameEpoch(envelope.cursor, covered) ||
			isAfter(envelope.cursor, covered),
	);
}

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
	const [status, setStatus] = useState<ChatSessionStatus>("loading");
	const [connection, setConnection] = useState<StreamStatus>("connecting");
	const [history, setHistory] = useState<ChatHistoryStatus>("loaded");
	const [loadAttempts, setLoadAttempts] = useState(0);
	const countAttempt = useCallback(
		() => setLoadAttempts((count) => count + 1),
		[],
	);
	const [outboxEntries, setOutboxEntries] = useState<OutboxEntry[]>([]);
	const [hasOlder, setHasOlder] = useState(false);
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const committedRef = useRef({ snapshot, hasOlder, loaded });
	useLayoutEffect(() => {
		committedRef.current = { snapshot, hasOlder, loaded };
	}, [snapshot, hasOlder, loaded]);

	const schedulerRef = useRef(options.scheduler ?? defaultScheduler);
	schedulerRef.current = options.scheduler ?? defaultScheduler;
	const waitRef = useRef(options.wait ?? defaultWait);
	waitRef.current = options.wait ?? defaultWait;
	const readSessionRef = useRef(options.readSession);
	readSessionRef.current = options.readSession;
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
		setSnapshot((prev) => reduceMany(prev, withoutCovered(prev.cursor, batch)));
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
	const seededRef = useRef(false);
	const requestItemBodiesRef = useRef<(itemIds: readonly string[]) => void>(
		() => {},
	);

	const requestItemBodies = useCallback(
		(itemIds: readonly string[]) => {
			for (const id of itemIds) {
				if (requestedBodiesRef.current.has(id)) continue;
				requestedBodiesRef.current.add(id);
				if (seededRef.current) bodyQueueRef.current.push(id);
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

	const applySeed = useCallback(
		(seed: Seed, merge: boolean, arrived: readonly Envelope[] = []) => {
			const requested = requestedBodiesRef.current;
			requestedBodiesRef.current = new Set();
			bodyAttemptsRef.current = new Map();
			seedGenerationRef.current += 1;
			seededRef.current = true;
			if (seed.kind === "whole") {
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
					countAttempt();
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
		[client, pageSize, applySeed, countAttempt],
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
		setLoadAttempts(0);
		setConnection("connecting");
		loadGenerationRef.current += 1;
		const primed = takePrimedSnapshot(client.sessionId);
		const cached = cachedSnapshot(client.sessionId);
		setSnapshot(cached ?? emptySnapshot());
		setHasOlder(false);
		setLoaded(null);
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
				// Older pages do not replace what is shown, so a missed change they hold stays missed.
				setLoaded({ client, missedEvents: nextBeforeRef.current !== null });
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

		const timed = timedWith(waitRef.current);
		let sharedReadHangs = false;

		const seed = async (attempt: number) => {
			countAttempt();
			let initial: InitialLoad;
			try {
				initial = await fetchInitialLoad({
					client,
					readSession:
						(sharedReadHangs ? null : readSessionRef.current) ??
						client.getSession,
					cached,
					pageSize,
					timed,
				});
			} catch (error) {
				if (cancelled) return;
				if (error instanceof TimedOutError) sharedReadHangs = true;
				setConnection("closed");
				retry(attempt);
				return;
			}
			if (cancelled) return;
			const { seed: loadedSeed, answer } = initial;
			let seeded: SessionSnapshot | null = null;
			if (loadedSeed) {
				seeded = applySeed(
					cached ? withCachedBodies(loadedSeed, cached) : loadedSeed,
					false,
				);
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
			setLoaded(loadedSeed && { client, missedEvents: false });
			setStatus("ready");
			subscribe(seeded?.cursor ?? answer?.cursor ?? null);
			if (!loadedSeed && answer?.session) scheduleHistory();
		};
		const subscribe = (since: Cursor | null) => {
			stream = client.subscribe({
				deltas,
				since,
				onEnvelope: (envelope) => {
					if (!isResetEnvelope(envelope)) enqueue(envelope);
				},
				onReset: () => {
					setLoaded((prev) => prev && { ...prev, missedEvents: true });
					void resync(true);
				},
				onStatusChange: (next) => {
					if (cancelled) return;
					connectedRef.current = next === "open" ? client : null;
					setConnection(next);
				},
			});
		};
		if (primed) {
			countAttempt();
			const seeded = applySeed({ kind: "whole", snapshot: primed }, false);
			setLoaded({ client, missedEvents: false });
			setStatus("ready");
			subscribe(seeded?.cursor ?? null);
		} else {
			void seed(0);
		}

		const save = () => {
			const { snapshot, hasOlder, loaded } = committedRef.current;
			if (loaded?.client !== client || snapshot.pendingReset) return;
			const complete = !loaded.missedEvents && !hasOlder;
			cacheTranscript(client.sessionId, snapshot, complete);
		};
		const unregister = registerOpenSnapshot(save);

		return () => {
			if (historyControlRef.current === historyControl) {
				historyControlRef.current = null;
			}
			loadGenerationRef.current += 1;
			unregister();
			save();
			cancelled = true;
			if (retryNowRef.current === retryNow) retryNowRef.current = null;
			if (connectedRef.current === client) connectedRef.current = null;
			seedGenerationRef.current += 1;
			seededRef.current = false;
			cancelRetry?.();
			cancelFlushRef.current?.();
			cancelFlushRef.current = null;
			pendingRef.current = [];
			stream?.close();
		};
	}, [client, deltasKey, pageSize, enqueue, resync, applySeed, countAttempt]);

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
		loadAttempts,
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
