import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import {
	composerApprovals,
	editedPromptContent,
	promptSteer,
	removeQueuedPrompts,
	runningTurnId,
	type SessionSnapshot,
	settledToolCalls,
} from "@superset/chat/core";
import {
	type Decision,
	isPromptNotQueued,
	notRunningSessionId,
	type UserContent,
	type UserMessage,
} from "@superset/chat/protocol";
import {
	ItemBodiesProvider,
	type ReadSession,
	useApprovals,
	useChatSession,
	usePendingPrompts,
	useQueuedPrompts,
	useStoredHistory,
} from "@superset/chat/react";
import { rawErrorMessage } from "@superset/i18n/errors";
import { randomUUID } from "expo-crypto";
import { useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { FileText, ListEnd } from "lucide-react-native";
import {
	type ComponentProps,
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { Alert, View } from "react-native";
import { Conversation } from "@/components/ai-elements/conversation";
import { Text } from "@/components/ui/text";
import { showActionSheet } from "@/lib/action-sheet";
import type { ChatAttachmentPart } from "@/lib/attachments/chatParts";
import {
	type ChatHost,
	createChatSessionClient,
	getChatTransport,
} from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import { useColumnInset } from "@/lib/layout";
import { useChatSendMode } from "@/screens/(authenticated)/hooks/useChatSendMode";
import { useWorkspacePagesQuery } from "@/screens/(authenticated)/pages/hooks/usePages";
import { usePendingChatLaunchStore } from "@/screens/(authenticated)/stores/pendingChatLaunchStore";
import {
	useChatOpenReport,
	useRowsDrawn,
} from "../../hooks/useChatOpenTelemetry";
import { useChatRecovery } from "../../hooks/useChatRecovery";
import {
	useListTimingLog,
	useStateChangeLog,
	useTranscriptCommitLog,
} from "../../hooks/useChatTimingLog";
import { type TextRow, useChatTranscript } from "../../hooks/useChatTranscript";
import {
	OLDER_PAGES_KEEP_POSITION,
	useLoadOlderOnStart,
} from "../../hooks/useLoadOlderOnStart";
import type { PullRequestDiffstat } from "../../hooks/usePullRequestDiffstat";
import { useStoredChatSnapshot } from "../../hooks/useStoredChatSnapshot";
import { useTapHandlers } from "../../hooks/useTapHandlers";
import { useActiveChatStore } from "../../stores/activeChatStore";
import { pendingOutbox } from "../../utils/pendingOutbox";
import {
	PULL_REQUEST_STATUS,
	type PullRequestStatus,
} from "../../utils/pullRequest";
import { runningTasks } from "../../utils/runningTasks";
import { ChatNotice } from "../ChatNotice";
import { ChatTranscriptRow } from "../ChatTranscriptRow";
import { Diffstat } from "../Diffstat";
import { OlderMessages } from "../OlderMessages";
import { WorkspaceWaitState } from "../WorkspaceWaitState";
import { ChatRecovery } from "./components/ChatRecovery";
import { DockChip } from "./components/DockChip";
import { DockRow } from "./components/DockRow";
import { LiveChangesPill } from "./components/LiveChangesPill";
import { RevealEditedMessage } from "./components/RevealEditedMessage";
import { RunningTasksChip } from "./components/RunningTasksChip";
import { ScrollToBottom } from "./components/ScrollToBottom";
import { StickToBottom } from "./components/StickToBottom";
import { useFilledHistory } from "./hooks/useFilledHistory";
import { useLiveChanges } from "./hooks/useLiveChanges";
import { useMessageEdit } from "./hooks/useMessageEdit";
import { useOnReconnect } from "./hooks/useOnReconnect";
import { useShownBodies } from "./hooks/useShownBodies";
import { useStopTask } from "./hooks/useStopTask";
import { chatSessionChrome } from "./utils/chatSessionChrome";
import { isChatOpening } from "./utils/isChatOpening";
import { outboxTiming, sendGateTiming } from "./utils/outboxTiming";
import { pagedHistory } from "./utils/pagedHistory";

const BANNER_SPACE = 36;

export type ChatAttachment = Omit<ChatAttachmentPart, "type">;

export interface ChatSessionViewHandle {
	send: (text: string, attachments?: ChatAttachment[]) => Promise<void>;
	/** Resolves to the chat that replaces this one, or null when nothing was sent. */
	saveEdit: () => Promise<string | null>;
}

export interface ChatSessionViewProps {
	sessionId: string;
	/** A cloud box: its stored copy shows, and its wake shows no connection state. */
	cloud: boolean;
	/** Turning true cuts a waiting first load short. */
	hostReady?: boolean;
	/** The host says no agent runs behind this chat, so its stored running work is over. */
	agentGone?: boolean;
	/** The stream opened again after a drop, so the host can have restarted. */
	onReconnect?: () => void;
	/** Set when the caller reads the session too, so that both share one request. */
	readSession?: ReadSession;
	/** Shown until the chat has any history, so a launch hands over without a blank frame. */
	placeholder?: SessionSnapshot;
	/** Takes prompts the host refused because the chat's agent is gone; false returns them to the composer. */
	onSessionGone?: (prompts: UserContent[][]) => boolean;
	onPromptsReturned?: (prompts: UserContent[][]) => void;
	onLaunchEnd?: (lost: boolean) => void;
	pendingPrompts: UserContent[][];
	holdPendingPrompts: boolean;
	onPendingPromptsSent: () => void;
	workspaceId: string;
	host: ChatHost;
	/** Null while a cloud box has no address: its stored rows show and nothing is asked. */
	hostUrl: string | null;
	onOpenSession: (sessionId: string) => void;
	onNewChat?: () => void;
	onTap?: () => void;
	/** The newest pull request sets the mark and the diffstat. */
	pullRequestChip?: {
		label: string;
		status: PullRequestStatus;
		diffstat: PullRequestDiffstat | null;
	};
	onOpenPullRequests?: () => void;
	fresh?: boolean;
	onFreshEnd?: () => void;
	notice?: ComponentProps<typeof ChatNotice>;
}

/**
 * A chat-v3 session in place of a terminal. The composer below the screen
 * sends through `send`; prompts typed while the agent works join the host's
 * queue, the same one desktop shows.
 */
export const ChatSessionView = forwardRef<
	ChatSessionViewHandle,
	ChatSessionViewProps
>(function ChatSessionView(
	{
		sessionId,
		placeholder,
		onSessionGone,
		onPromptsReturned,
		onLaunchEnd,
		pendingPrompts,
		holdPendingPrompts,
		onPendingPromptsSent,
		workspaceId,
		host,
		hostUrl,
		onOpenSession,
		onNewChat,
		onTap,
		pullRequestChip,
		onOpenPullRequests,
		cloud,
		hostReady,
		agentGone = false,
		onReconnect,
		readSession,
		fresh = false,
		onFreshEnd,
		notice,
	},
	ref,
) {
	const { t } = useLingui();
	const { organizationId, machineId } = host;
	const reportOpen = useChatOpenReport();
	const client = useMemo(
		() =>
			hostUrl === null
				? null
				: createChatSessionClient({
						sessionId,
						host: { organizationId, machineId },
						hostUrl,
					}),
		[sessionId, organizationId, machineId, hostUrl],
	);
	useEffect(() => () => client?.close(), [client]);

	const chat = useChatSession({
		client,
		sessionId,
		mintId: randomUUID,
		hostReady,
		readSession,
	});
	const steerByDefault = useChatSendMode() === "steer";
	const stored = useStoredChatSnapshot({
		workspaceId: cloud ? workspaceId : null,
		sessionId,
		kind: "chat",
	});
	const history = useFilledHistory(
		useStoredHistory(stored.snapshot, chat.snapshot),
		stored.bodies.read,
	);
	const paged = pagedHistory(history, chat, stored);
	const olderPages = useLoadOlderOnStart({
		hasOlder: paged.hasOlder,
		onLoadOlder: paged.loadOlder,
	});
	const bodies = useShownBodies(
		chat,
		stored.bodies,
		!cloud || (chat.status === "ready" && hostReady !== false),
	);
	const [settledId, setSettledId] = useState<string | null>(null);
	const settled = settledId === sessionId;
	if (chat.connection !== "connecting" && !settled) setSettledId(sessionId);
	const chrome = chatSessionChrome({
		hasPlaceholder: placeholder !== undefined,
		historyShown: history.items.size > 0,
		sessionStatus: chat.snapshot.session?.status,
		settled,
		connection: chat.connection,
		sandbox: cloud,
	});
	const showPlaceholder = chrome.launch === "waiting";
	useOnReconnect(chat.connection === "open", onReconnect);
	/** A saved copy's running turn, queue and approvals were true when it was saved, not now. */
	const loaded = hostUrl !== null && chat.status === "ready";
	const live = loaded && chat.snapshot.session?.status !== "dead" && !agentGone;
	const shown = placeholder && showPlaceholder ? placeholder : history;
	useEffect(() => {
		if (chrome.launch === "done" || chrome.launch === "lost")
			onLaunchEnd?.(chrome.launch === "lost");
	}, [chrome.launch, onLaunchEnd]);
	const { clientIds: pendingIds, keepClientId } = usePendingPrompts({
		held: holdPendingPrompts,
		mintId: randomUUID,
		onSent: onPendingPromptsSent,
		prompts: pendingPrompts,
		ready: chat.status === "ready",
		sendPrompt: chat.sendPrompt,
	});
	const sentOutbox = chat.outbox;
	useStateChangeLog("outbox", __DEV__ ? outboxTiming(sentOutbox) : "");
	useStateChangeLog(
		"send gate",
		__DEV__
			? sendGateTiming({
					sessionId,
					connection: chat.connection,
					status: chat.status,
					hostReady,
					held: holdPendingPrompts,
					pending: pendingPrompts.length,
				})
			: "",
	);
	const discardPrompt = chat.discardPrompt;
	useEffect(() => {
		const failed = sentOutbox.filter((entry) => entry.state === "failed");
		if (failed.length === 0) return;
		const gone = failed.filter(
			(entry) => notRunningSessionId(entry.lastError) !== null,
		);
		for (const entry of gone) keepClientId(entry.content, entry.clientId);
		const handedOver =
			gone.length > 0 &&
			onSessionGone?.(gone.map((entry) => entry.content)) === true;
		const restored = handedOver
			? failed.filter((entry) => !gone.includes(entry))
			: failed;
		for (const entry of failed) discardPrompt(entry.clientId);
		if (restored.length > 0)
			onPromptsReturned?.(restored.map((entry) => entry.content));
	}, [
		sentOutbox,
		discardPrompt,
		onSessionGone,
		onPromptsReturned,
		keepClientId,
	]);
	const outbox = useMemo(
		() =>
			pendingPrompts.length === 0
				? chat.outbox
				: [...chat.outbox, ...pendingOutbox(pendingPrompts, pendingIds)],
		[chat.outbox, pendingPrompts, pendingIds],
	);
	const { groups, textRows, positions, openActivity } = useChatTranscript(
		shown,
		outbox,
		workspaceId,
		live && chrome.clockRuns,
		bodies,
	);
	useTranscriptCommitLog("live", textRows.length);
	const onRowsDrawn = useRowsDrawn("live", textRows.length);
	const logListTiming = useListTimingLog("live");
	const items = history.items.size;
	const storedItems = stored.snapshot?.items.size ?? null;
	const seedReady = chat.status === "ready";
	const ownSource = seedReady ? "live" : "device";
	const rowsSource =
		items === 0 ? null : chat.snapshot.items.size === 0 ? "stored" : ownSource;
	const empty =
		chat.history === "loaded" && (items === 0 || textRows.length === 0);
	const streamOpen = chat.connection === "open";
	const loadAttempts = chat.loadAttempts;
	useEffect(() => {
		reportOpen({
			rowsSource,
			empty,
			items,
			storedItems,
			loadAttempts,
			seedReady,
			streamOpen,
		});
	}, [
		reportOpen,
		rowsSource,
		empty,
		items,
		storedItems,
		loadAttempts,
		seedReady,
		streamOpen,
	]);
	const [dockHeight, setDockHeight] = useState(0);
	const listKey = textRows.length === 0 ? "empty" : "rows";
	const queued = useQueuedPrompts(chat.snapshot);
	const session = chat.snapshot.session;
	const starting = session?.status === "starting";
	const queuePaused = session?.queuePaused === true;
	const queuePausedByLimit =
		session?.queuePausedByLimit === true || session?.usageLimit !== undefined;
	const queuePausedByShutdown = session?.queuePausedByShutdown === true;
	const queuePausedByRecovery = session?.queuePausedByRecovery === true;
	const queueControls = loaded && session?.queueControls === true;
	const harness = session?.harness;
	const turnId = loaded ? runningTurnId(chat.snapshot.turns) : null;
	const stoppableTurnId = session?.awaitingBackground ? null : turnId;
	const backgroundTasks = live ? session?.backgroundTasks : undefined;
	const tasks = useMemo(() => runningTasks(backgroundTasks), [backgroundTasks]);
	const settledTools = useMemo(
		() => settledToolCalls(groups.find((group) => group.turnId === turnId)),
		[groups, turnId],
	);
	const liveChanges = useLiveChanges({
		workspaceId,
		running: live && turnId !== null,
		settledTools,
	});

	const { items: pages, refetch: refetchPages } =
		useWorkspacePagesQuery(workspaceId);
	const pageCount = pages.length;
	const previousTurnId = useRef(turnId);
	useEffect(() => {
		const endedTurnId = previousTurnId.current;
		previousTurnId.current = turnId;
		if (endedTurnId !== null && endedTurnId !== turnId) void refetchPages();
	}, [turnId, refetchPages]);

	const hasPendingLaunch = usePendingChatLaunchStore(
		(state) => sessionId in state.bySessionId,
	);
	const launchStarted = useRef(false);
	useEffect(() => {
		if (!hasPendingLaunch || launchStarted.current) return;
		if (chat.status !== "ready") return;
		launchStarted.current = true;
		const launch = usePendingChatLaunchStore.getState().take(sessionId);
		if (launch && launch.content.length > 0) chat.sendPrompt(launch.content);
	}, [hasPendingLaunch, chat, sessionId]);

	const failureCopy = useCallback(
		(cause: unknown) =>
			hostUrl === null
				? t({ message: "Wait until the chat has loaded." })
				: errorCopy(cause),
		[hostUrl, t],
	);
	const failAlert = useCallback(
		(title: string) => (cause: unknown) =>
			Alert.alert(title, failureCopy(cause)),
		[failureCopy],
	);

	const { respondToApproval } = chat;
	const onRespond = useCallback(
		(approvalId: string, decision: Decision) =>
			respondToApproval(approvalId, decision).catch(
				failAlert(t({ message: "Could not answer the agent" })),
			),
		[respondToApproval, failAlert, t],
	);

	const stopTurn = useCallback(
		(id: string | null) => {
			if (!id) return;
			void chat
				.cancelTurn(id, { pauseQueue: true })
				.catch(failAlert(t({ message: "Could not stop the agent" })));
		},
		[chat, failAlert, t],
	);
	const stop = useCallback(
		() => stopTurn(stoppableTurnId),
		[stopTurn, stoppableTurnId],
	);

	const { stopBackgroundTask } = chat;
	const stopTaskFailed = useCallback(
		(cause?: unknown) =>
			Alert.alert(
				t({ message: "Couldn't stop the background task" }),
				cause === undefined ? undefined : errorCopy(cause),
			),
		[t],
	);
	const stopTask = useStopTask({
		tasks,
		stop: stopBackgroundTask,
		onFail: stopTaskFailed,
	});

	const branchFrom = useCallback(
		(itemId: string) => {
			if (hostUrl === null) return;
			showActionSheet(
				{
					options: [
						t({ message: "Branch from here" }),
						t({ message: "Cancel" }),
					],
					cancelButtonIndex: 1,
				},
				(index) => {
					if (index !== 0) return;
					const transport = getChatTransport(hostUrl);
					void transport
						.forkSession({
							commandId: randomUUID(),
							sessionId,
							workspaceId,
							fromItemId: itemId,
						})
						.then((forked) => {
							if (!forked) {
								Alert.alert(
									t({ message: "This agent can't branch a conversation" }),
								);
								return;
							}
							onOpenSession(forked.sessionId);
						})
						.catch(failAlert(t({ message: "Could not branch the chat" })));
				},
			);
		},
		[hostUrl, sessionId, workspaceId, onOpenSession, failAlert, t],
	);
	const { editingId, editMessage, saveEdit } = useMessageEdit({
		sessionId,
		workspaceId,
		hostUrl,
		snapshot: history,
		running: turnId !== null,
		onStop: () => stopTurn(turnId),
		ready:
			loaded &&
			chat.history === "loaded" &&
			!chat.hasOlder &&
			!showPlaceholder &&
			!holdPendingPrompts,
	});

	const availableModes = session?.availableModes;
	const modes = useMemo(() => availableModes ?? [], [availableModes]);
	const confirmedModeId = session?.modeId;
	const [pendingMode, setPendingMode] = useState<{
		modeId: string;
		from: string | undefined;
	}>();
	const pendingModeId =
		pendingMode && pendingMode.from === confirmedModeId
			? pendingMode.modeId
			: undefined;
	const selectMode = useCallback(
		(modeId: string) => {
			setPendingMode({ modeId, from: confirmedModeId });
			void chat.setMode(modeId).catch((cause: unknown) => {
				setPendingMode(undefined);
				failAlert(t({ message: "Could not change the mode" }))(cause);
			});
		},
		[chat, confirmedModeId, failAlert, t],
	);

	const sessionConfigOptions = session?.configOptions;
	const configOptions = useMemo(
		() => sessionConfigOptions ?? [],
		[sessionConfigOptions],
	);
	const selectConfigOption = useCallback(
		(configId: string, value: string) =>
			void chat
				.setConfigOption(configId, value)
				.catch(failAlert(t({ message: "Could not change the setting" }))),
		[chat, failAlert, t],
	);

	const steerQueued = useCallback(
		(itemId: string) =>
			void chat
				.steerQueuedPrompt(itemId)
				.catch(failAlert(t({ message: "Could not steer" }))),
		[chat, failAlert, t],
	);
	const removeQueued = useCallback(
		(itemId: string) =>
			void chat
				.removeQueuedPrompt(itemId)
				.catch(failAlert(t({ message: "Could not delete" }))),
		[chat, failAlert, t],
	);
	const updateQueued = useCallback(
		async (prompt: UserMessage, text: string) => {
			try {
				await chat.updateQueuedPrompt(
					prompt.id,
					editedPromptContent(prompt.content, text),
				);
				return true;
			} catch (cause) {
				Alert.alert(
					t({ message: "Couldn't update the queue" }),
					isPromptNotQueued(rawErrorMessage(cause))
						? t({ message: "The agent already has this message." })
						: failureCopy(cause),
				);
				return false;
			}
		},
		[chat, failureCopy, t],
	);
	const clearQueued = useCallback(
		(prompts: readonly UserMessage[]) =>
			void removeQueuedPrompts(prompts, chat.removeQueuedPrompt).catch(
				failAlert(t({ message: "Couldn't update the queue" })),
			),
		[chat, failAlert, t],
	);
	const resumeQueue = useCallback(
		() =>
			void chat
				.resumeQueue()
				.catch(failAlert(t({ message: "Could not resume" }))),
		[chat, failAlert, t],
	);

	const hitAtMs = session?.usageLimit?.hitAtMs;
	const recovery = useChatRecovery({
		chat,
		host,
		sessionId,
		hostUrl,
		workspaceId,
		onOpenSession,
		blocked:
			showPlaceholder ||
			starting ||
			(session?.status === "dead" && (!!notice || holdPendingPrompts)) ||
			turnId !== null ||
			pendingPrompts.length > 0,
	});
	const { available, providerLabel, disabled, busy } = recovery;
	const actions = {
		switchAccount: recovery.switchAccount,
		selectMode,
		selectConfigOption,
		stop,
		steerQueued,
		removeQueued,
		updateQueued,
		clearQueued,
		resumeQueue,
	};
	const actionsRef = useRef(actions);
	actionsRef.current = actions;
	useEffect(() => {
		useActiveChatStore.getState().publish(sessionId, {
			accountPicker:
				hitAtMs !== undefined && providerLabel && available?.choices.length
					? {
							hitAtMs,
							providerLabel,
							accounts: available,
							disabled: disabled || busy,
							onSwitch: (key) => actionsRef.current.switchAccount(hitAtMs, key),
						}
					: undefined,
			modes,
			currentModeId: pendingModeId ?? confirmedModeId,
			configOptions,
			running: stoppableTurnId !== null,
			queued,
			queuePaused,
			queuePausedByLimit,
			queuePausedByShutdown,
			queuePausedByRecovery,
			queueControls,
			selectMode: (modeId) => actionsRef.current.selectMode(modeId),
			selectConfigOption: (configId, value) =>
				actionsRef.current.selectConfigOption(configId, value),
			stop: () => actionsRef.current.stop(),
			steerQueued: (itemId) => actionsRef.current.steerQueued(itemId),
			removeQueued: (itemId) => actionsRef.current.removeQueued(itemId),
			updateQueued: (prompt, text) =>
				actionsRef.current.updateQueued(prompt, text),
			clearQueued: (prompts) => actionsRef.current.clearQueued(prompts),
			resumeQueue: () => actionsRef.current.resumeQueue(),
		});
	}, [
		hitAtMs,
		providerLabel,
		available,
		disabled,
		busy,
		sessionId,
		modes,
		pendingModeId,
		confirmedModeId,
		configOptions,
		stoppableTurnId,
		queued,
		queuePaused,
		queuePausedByLimit,
		queuePausedByShutdown,
		queuePausedByRecovery,
		queueControls,
	]);
	useEffect(
		() => () => useActiveChatStore.getState().clear(sessionId),
		[sessionId],
	);

	const approvals = useApprovals(chat.snapshot);
	useImperativeHandle(
		ref,
		() => ({
			send: async (text: string, attachments: ChatAttachment[] = []) => {
				if (!text.trim() && attachments.length === 0) return;
				const content: UserContent[] = [
					...(text.trim() ? [{ type: "text" as const, text }] : []),
					...attachments.map((attachment) => ({
						...attachment,
						type: "attachment" as const,
					})),
				];
				const { answer, blocking } = composerApprovals(
					loaded ? approvals : [],
					content,
				);
				if (answer) {
					await chat.respondToApproval(answer.id, answer.decision);
					return;
				}
				for (const approval of blocking) {
					void chat
						.respondToApproval(approval.id, { type: "cancel" })
						.catch(() => {});
				}
				chat.sendPrompt(
					content,
					promptSteer({
						runningTurnId: turnId,
						hasPendingApproval: blocking.length > 0,
						steer: steerByDefault,
						softDefault: true,
					}),
				);
			},
			saveEdit,
		}),
		[chat, approvals, loaded, turnId, steerByDefault, saveEdit],
	);

	const router = useRouter();
	const headerHeight = useHeaderHeight();
	const canBranch = !showPlaceholder && hostUrl !== null;

	const openPages = () => {
		const [page] = pages;
		if (pages.length === 1 && page) {
			router.push({
				pathname: "/(authenticated)/pages/[slug]",
				params: { slug: page.slug },
			});
			return;
		}
		router.push({
			pathname: "/(authenticated)/workspace/[id]/pages",
			params: { id: workspaceId },
		});
	};

	const { retryPrompt } = chat;
	const shownItems = shown.items;
	const renderRow = useCallback(
		({ item: { row, text }, index }: { item: TextRow; index: number }) => (
			<ChatTranscriptRow
				harness={harness}
				hostUrl={hostUrl ?? undefined}
				items={shownItems}
				modeId={confirmedModeId}
				onDiscardPrompt={discardPrompt}
				onBranchMessage={canBranch ? branchFrom : undefined}
				editing={row.kind === "item" && row.item.id === editingId}
				onEditMessage={editMessage}
				onOpenActivity={openActivity}
				onRespond={loaded ? onRespond : undefined}
				onRetryPrompt={retryPrompt}
				position={positions[index] ?? "single"}
				row={row}
				sessionId={sessionId}
				text={text}
			/>
		),
		[
			sessionId,
			harness,
			confirmedModeId,
			hostUrl,
			shownItems,
			discardPrompt,
			retryPrompt,
			loaded,
			onRespond,
			branchFrom,
			canBranch,
			editMessage,
			editingId,
			positions,
			openActivity,
		],
	);

	const editingIndex = editingId
		? textRows.findIndex(
				({ row }) => row.kind === "item" && row.item.id === editingId,
			)
		: -1;
	useEffect(() => {
		if (fresh && ((loaded && !starting) || textRows.length > 0)) onFreshEnd?.();
	}, [fresh, loaded, starting, textRows.length, onFreshEnd]);
	const tapHandlers = useTapHandlers(onTap);
	const columnInset = useColumnInset(16);

	const banner =
		chrome.banner === "ended"
			? t({ message: "This chat has ended." })
			: chrome.banner === "reconnecting"
				? t({ message: "Reconnecting…" })
				: null;
	const opening = isChatOpening({
		status: chat.status,
		hasRows: textRows.length > 0,
		fresh,
		launchWaiting: showPlaceholder,
		explained:
			banner !== null || notice !== undefined || paged.history !== "loaded",
	});

	return (
		<View className="flex-1">
			{banner ? (
				<View
					className="bg-secondary absolute z-10 self-center rounded-full px-3.5 py-1.5"
					style={{ top: headerHeight + 8 }}
				>
					<Text className="text-foreground text-xs font-medium">{banner}</Text>
				</View>
			) : null}
			<ItemBodiesProvider requestItemBodies={bodies.request}>
				<View className="flex-1" {...tapHandlers}>
					<Conversation
						contentContainerStyle={{
							paddingTop: headerHeight + 16 + (banner ? BANNER_SPACE : 0),
							paddingHorizontal: columnInset,
						}}
						{...olderPages.listProps}
						data={textRows}
						{...(editingIndex >= 0 && { maintainScrollAtEnd: false })}
						key={listKey}
						keyExtractor={({ row }) => row.key}
						ListHeaderComponent={
							<OlderMessages
								hasOlder={paged.hasOlder}
								history={paged.history}
								onRetryHistory={paged.retryHistory}
								page={olderPages}
								truncated={paged.truncated}
							/>
						}
						ListFooterComponent={<View style={{ height: dockHeight + 8 }} />}
						keyboardDismissMode="interactive"
						maintainVisibleContentPosition={OLDER_PAGES_KEEP_POSITION}
						onLoad={textRows.length > 0 ? onRowsDrawn : undefined}
						onTiming={textRows.length > 0 ? logListTiming : undefined}
						renderItem={renderRow}
					>
						<StickToBottom inset={dockHeight} />
						<ScrollToBottom />
						{editingIndex >= 0 ? (
							<RevealEditedMessage
								key={editingId}
								index={editingIndex}
								top={headerHeight + 16}
								bottom={dockHeight + 8}
							/>
						) : null}
					</Conversation>
					{opening ? (
						<View className="absolute inset-0" pointerEvents="none">
							<WorkspaceWaitState label={t({ message: "Loading chat" })} />
						</View>
					) : null}
				</View>
			</ItemBodiesProvider>
			<View
				className="absolute inset-x-0 bottom-0 gap-2 pb-2"
				style={{ paddingHorizontal: columnInset - 4 }}
				onLayout={(event) => setDockHeight(event.nativeEvent.layout.height)}
				pointerEvents="box-none"
			>
				{notice ? <ChatNotice {...notice} /> : null}
				{!showPlaceholder &&
					!starting &&
					(session?.status !== "dead" || recovery.failure) && (
						<ChatRecovery
							key={sessionId}
							chat={chat}
							cloud={cloud}
							onNewChat={onNewChat}
							onChangeModel={
								configOptions.some(
									(option) =>
										option.category === "model" && option.options.length > 1,
								)
									? () =>
											router.push({
												pathname:
													"/(authenticated)/workspace/[id]/chat-settings",
												params: { id: workspaceId, session: sessionId },
											})
									: undefined
							}
							recovery={recovery}
							onPickAccount={() =>
								router.push({
									pathname: "/(authenticated)/workspace/[id]/switch-account",
									params: {
										id: workspaceId,
										session: sessionId,
										hitAtMs: String(hitAtMs),
									},
								})
							}
						/>
					)}
				{queued.length > 0 ||
				tasks.length > 0 ||
				liveChanges ||
				pullRequestChip ||
				pageCount > 0 ? (
					<DockRow>
						{queued.length > 0 ? (
							<DockChip
								count={queued.length}
								icon={ListEnd}
								label={
									queuePaused
										? t({ message: "Queue paused" })
										: t({ message: "Queued" })
								}
								onPress={() =>
									router.push(
										`/(authenticated)/workspace/${workspaceId}/queued?session=${sessionId}`,
									)
								}
							/>
						) : null}
						{tasks.length > 0 ? (
							<RunningTasksChip
								onStop={stopTask}
								sessionId={sessionId}
								tasks={tasks}
								workspaceId={workspaceId}
							/>
						) : null}
						{liveChanges ? (
							<LiveChangesPill
								changes={liveChanges}
								workspaceId={workspaceId}
							/>
						) : null}
						{pullRequestChip && onOpenPullRequests ? (
							<DockChip
								icon={PULL_REQUEST_STATUS[pullRequestChip.status].icon}
								iconClassName={PULL_REQUEST_STATUS[pullRequestChip.status].ink}
								label={pullRequestChip.label}
								onPress={onOpenPullRequests}
							>
								{pullRequestChip.diffstat ? (
									<Diffstat
										{...pullRequestChip.diffstat}
										className="text-[15px]"
									/>
								) : null}
							</DockChip>
						) : null}
						{pageCount > 0 ? (
							<DockChip
								icon={FileText}
								label={t({
									message: plural(pageCount, {
										one: "# page",
										other: "# pages",
									}),
								})}
								onPress={openPages}
							/>
						) : null}
					</DockRow>
				) : null}
			</View>
		</View>
	);
});
