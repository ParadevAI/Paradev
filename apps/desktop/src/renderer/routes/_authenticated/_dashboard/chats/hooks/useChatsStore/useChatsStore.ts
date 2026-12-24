import type { ChatState } from "@superset/chats-core";
import {
	applyEvent,
	type ConnectionState,
	createChatDispatch,
	createFileSends,
	createMessageHistory,
	createReadMarker,
	createTaskActions,
	createThreadSync,
	createThreadTalks,
	createTurnWatches,
	createTypingReporter,
	createTypingWatch,
	createWorkspaceActions,
	EMPTY_LIVE,
	type LiveAction,
	type LiveTurns,
	type LoadStatus,
	liveTurnsReducer,
	type SyncApi,
	type SyncSignal,
	type SyncStatus,
	startSync,
	syncStoreReducer,
	threadTurns,
	withTraces,
} from "@superset/chats-sync";
import { CHATS_REALTIME_PATH } from "@superset/shared/chats-realtime";
import { toast } from "@superset/ui/sonner";
import {
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import { env } from "renderer/env.renderer";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { useThreadTabsStore } from "../../stores/threadTabsStore";
import { createActionBatcher, nextFrame } from "../../utils/actionBatch";
import { moveChatDraft } from "../../utils/chatDrafts";
import { createChatsApi } from "../../utils/chatsApi";
import { devShowsWork } from "../../utils/devShowsWork";
import { followSessionLog } from "../../utils/sessionLogFollower";

const applyAll = (state: LiveTurns, actions: LiveAction[]) =>
	actions.reduce(liveTurnsReducer, state);

const REALTIME_URL = `${env.REALTIME_URL.replace(/^http/, "ws")}${CHATS_REALTIME_PATH}`;
const UNAUTHORIZED_RETRY_MS = 15_000;
const NO_THREADS: string[] = [];

/** A clock that never repeats a millisecond, so files sent together keep the order they were picked in. */
function increasingNow(): () => Date {
	let last = 0;
	return () => {
		last = Math.max(Date.now(), last + 1);
		return new Date(last);
	};
}

/** A call the chat API does not serve yet fails as a request would, so the sync layer's own error path shows it. */
function withUnserved<Api extends object>(api: Api): SyncApi & Api {
	return new Proxy(api, {
		get: (target, key) =>
			Reflect.get(target, key) ??
			(() =>
				Promise.reject(
					new Error(`Chats: ${String(key)} is not available yet`),
				)),
	}) as SyncApi & Api;
}

/**
 * Chat state for one organization, kept in step with the API: one bootstrap,
 * then realtime events and the person's own actions, applied optimistically
 * and rolled back with a toast when the API refuses them.
 */
export function useChatsStore(organizationId: string) {
	const api = useMemo(
		() => createChatsApi(apiTrpcClient, organizationId),
		[organizationId],
	);
	const [state, store] = useReducer(syncStoreReducer, null);
	const [status, setStatus] = useState<LoadStatus>({ kind: "loading" });
	const [connection, setConnection] = useState<ConnectionState>("connecting");
	const [syncStatus, setSyncStatus] = useState<SyncStatus>("live");
	const stateRef = useRef(state);
	stateRef.current = state;

	const update = useCallback(
		(change: (current: ChatState) => ChatState) =>
			store({ type: "update", change }),
		[],
	);
	const listeners = useRef(new Set<(signal: SyncSignal) => void>());
	const [turns, applyToTurns] = useReducer(applyAll, EMPTY_LIVE);
	const [batcher] = useState(() =>
		createActionBatcher<LiveAction>({
			deliver: applyToTurns,
			deferred: (action) =>
				action.type === "update" || action.type === "stream",
			schedule: nextFrame,
		}),
	);
	const apiRef = useRef(api);
	apiRef.current = api;
	const [debugView, setDebugView] = useState(false);
	useEffect(() => {
		let isCurrent = true;
		setDebugView(false);
		api.debug.enabled().then(
			(enabled) => isCurrent && setDebugView(enabled),
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [api]);
	const meId = state?.meId;
	const devs = state?.devs;
	const showsWork = useCallback(
		(devId: string) =>
			devShowsWork(meId && devs ? { meId, devs } : null, debugView, devId),
		[debugView, meId, devs],
	);
	const [watches] = useState(() =>
		createTurnWatches({
			ticket: (devId, groupId) =>
				apiRef.current.debug.watchToken(devId, groupId),
			onUpdate: (turnId, update) =>
				batcher.push({ type: "update", turnId, update }),
			fallback: (turn, onStream) =>
				followSessionLog({
					ticket: () =>
						apiRef.current.debug.sessionLog(
							turn.devId,
							turn.groupId,
							turn.threadId,
						),
					turnId: turn.turnId,
					onStream,
				}),
			onStream: (turnId, stream) =>
				batcher.push({ type: "stream", turnId, stream }),
		}),
	);
	const [viewedChatId, watchChat] = useState<string | null>(null);
	const [viewedThreadIds, watchThreads] = useState<string[]>(NO_THREADS);
	useEffect(
		() =>
			watches.update(
				[
					...turns.active,
					...viewedThreadIds.flatMap((threadId) =>
						threadTurns(turns, threadId).active.map((turn) => ({
							...turn,
							threadId,
						})),
					),
				].filter((turn) => showsWork(turn.devId)),
				viewedChatId,
			),
		[watches, turns, viewedChatId, viewedThreadIds, showsWork],
	);
	const showsWorkRef = useRef(showsWork);
	showsWorkRef.current = showsWork;
	const messageDetails = useCallback(
		async (messageId: string) => {
			const details = await api.messageDetails(messageId);
			return withTraces(details, (turn) =>
				showsWorkRef.current(turn.devId)
					? api.debug.turnTrace(turn.id)
					: Promise.resolve(null),
			);
		},
		[api],
	);
	useEffect(
		() => () => {
			watches.stop();
			batcher.stop();
		},
		[watches, batcher],
	);
	const signal = useCallback(
		(event: SyncSignal) => {
			batcher.push(event);
			for (const listener of listeners.current) listener(event);
		},
		[batcher],
	);
	const subscribe = useCallback((listener: (signal: SyncSignal) => void) => {
		listeners.current.add(listener);
		return () => {
			listeners.current.delete(listener);
		};
	}, []);

	const threadSync = useMemo(
		() =>
			createThreadSync({
				api,
				getState: () => stateRef.current,
				update,
				onThread: (thread, requestedAt) =>
					batcher.push({ type: "thread", thread, requestedAt }),
			}),
		[api, update, batcher],
	);
	useEffect(() => {
		const unsubscribe = subscribe(threadSync.signal);
		return () => {
			unsubscribe();
			threadSync.stop();
		};
	}, [subscribe, threadSync]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new message in a thread on screen is read too
	useEffect(() => threadSync.changed(), [threadSync, state?.threadMessages]);

	const live = useMemo(
		() => ({
			subscribe,
			loadOlderMessages: createMessageHistory({
				api,
				getState: () => stateRef.current,
				update,
			}).loadOlderMessages,
			loadOlderWork: watches.loadOlder,
			reads: createReadMarker({
				send: api.markRead,
				getState: () => stateRef.current,
				update,
			}),
			files: createFileSends({ api, update, now: increasingNow() }),
			fileLink: api.fileLink,
			messageDetails,
			registry: api.registry,
			registryListing: api.registryListing,
			typing: {
				watch: createTypingWatch({ subscribe }),
				reporter: createTypingReporter({ send: api.reportTyping }),
			},
		}),
		[api, update, subscribe, messageDetails, watches],
	);
	useEffect(() => live.reads.stop, [live]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new message in the chat on screen is read too
	useEffect(() => live.reads.changed(), [live, state?.messages]);

	const fail = useCallback((title: string, error: unknown) => {
		toast.error(title, {
			description: error instanceof Error ? error.message : undefined,
		});
	}, []);

	const dispatch = useMemo(
		() =>
			createChatDispatch({
				api: withUnserved(api),
				getState: () => stateRef.current,
				update,
				fail,
				notify: (title, description) => toast(title, { description }),
			}),
		[api, update, fail],
	);

	const threadTalks = useMemo(
		() =>
			createThreadTalks({
				api: withUnserved(api),
				dispatchInMain: dispatch,
				getState: () => stateRef.current,
				update,
				subscribe,
				fail,
				notify: (title, description) => toast(title, { description }),
				onStarted: (newId, threadId) => {
					moveChatDraft(newId, threadId);
					useThreadTabsStore.getState().replaceTab(newId, threadId);
				},
				now: increasingNow(),
			}),
		[api, dispatch, update, subscribe, fail],
	);

	const session = useRef<ReturnType<typeof startSync> | null>(null);
	const [restarts, setRestarts] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `restarts` starts the sync again
	useEffect(() => {
		let restartTimer: ReturnType<typeof setTimeout> | undefined;
		const sync = startSync({
			api,
			realtimeUrl: REALTIME_URL,
			onSnapshot: (fresh, confirmedClientIds, heardThreadIds) => {
				store({ type: "refresh", fresh, confirmedClientIds, heardThreadIds });
				setStatus({ kind: "ready" });
			},
			onLoadError: () =>
				setStatus((current) =>
					current.kind === "ready" ? current : { kind: "error", message: "" },
				),
			onEvent: (event) => update((current) => applyEvent(current, event)),
			signal,
			onConnection: setConnection,
			onStatus: setSyncStatus,
			// The sync stops for good on a refused sign-in, which here may only be a token being renewed: start it again shortly.
			onUnauthorized: () => {
				setStatus((current) =>
					current.kind === "ready" ? current : { kind: "error", message: "" },
				);
				restartTimer = setTimeout(
					() => setRestarts((count) => count + 1),
					UNAUTHORIZED_RETRY_MS,
				);
			},
		});
		session.current = sync;
		const resume = () => {
			if (document.visibilityState === "visible") sync.resume();
		};
		window.addEventListener("focus", resume);
		document.addEventListener("visibilitychange", resume);
		return () => {
			window.removeEventListener("focus", resume);
			document.removeEventListener("visibilitychange", resume);
			clearTimeout(restartTimer);
			sync.stop();
			session.current = null;
		};
	}, [api, update, signal, restarts]);

	const actions = useMemo(
		() =>
			createWorkspaceActions({
				api: withUnserved(api),
				getState: () => stateRef.current,
				update,
				fail,
				groupsChanged: () => session.current?.groupsChanged(),
				signal,
			}),
		[api, update, fail, signal],
	);

	const taskActions = useMemo(
		() =>
			createTaskActions({
				api,
				getState: () => stateRef.current,
				update,
				fail,
			}),
		[api, update, fail],
	);

	const retry = useCallback(
		() => session.current?.refresh() ?? Promise.resolve(),
		[],
	);

	return {
		state,
		status,
		connection,
		syncStatus,
		dispatch,
		actions,
		taskActions,
		live,
		turns,
		showsWork,
		/** Says which chat is on screen: its Devs' running turns are streamed from their boxes, or their session logs. */
		watchChat,
		/** The same for the threads on screen. */
		watchThreads,
		threadSync,
		threadTalks,
		retry,
	};
}

export type ChatsStore = ReturnType<typeof useChatsStore>;
