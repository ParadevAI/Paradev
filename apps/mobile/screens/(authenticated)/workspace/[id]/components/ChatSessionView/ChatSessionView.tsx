import { Trans, useLingui } from "@lingui/react/macro";
import {
	composerAnswer,
	launchConfigSelections,
	promptSteer,
	runningTurnId,
	type SessionSnapshot,
} from "@superset/chat/core";
import {
	type Decision,
	notRunningSessionId,
	type UserContent,
} from "@superset/chat/protocol";
import {
	ItemBodiesProvider,
	useApprovals,
	useChatSession,
	usePendingPrompts,
	useQueuedPrompts,
	useStoredHistory,
} from "@superset/chat/react";
import { randomUUID } from "expo-crypto";
import { useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { ListEnd } from "lucide-react-native";
import {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { Alert, Pressable, View } from "react-native";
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
import { usePendingChatLaunchStore } from "@/screens/(authenticated)/stores/pendingChatLaunchStore";
import { useTranscriptCommitLog } from "../../hooks/useChatTimingLog";
import { type TextRow, useChatTranscript } from "../../hooks/useChatTranscript";
import type { PullRequestDiffstat } from "../../hooks/usePullRequestDiffstat";
import { useStoredChatSnapshot } from "../../hooks/useStoredChatSnapshot";
import { useTapHandlers } from "../../hooks/useTapHandlers";
import { useActiveChatStore } from "../../stores/activeChatStore";
import { pendingOutbox } from "../../utils/pendingOutbox";
import {
	PULL_REQUEST_STATUS,
	type PullRequestStatus,
} from "../../utils/pullRequest";
import { ChatEmptyState } from "../ChatEmptyState";
import { ChatLoadState } from "../ChatLoadState";
import { ChatTranscriptRow } from "../ChatTranscriptRow";
import { Diffstat } from "../Diffstat";
import { RowsBeforeLayout } from "../RowsBeforeLayout";
import { DOCK_CHIP_HEIGHT, DockChip } from "./components/DockChip";
import { ScrollToBottom } from "./components/ScrollToBottom";
import { StickToBottom } from "./components/StickToBottom";
import { chatLoader } from "./utils/chatLoader";
import { chatSessionChrome } from "./utils/chatSessionChrome";
import { isChatEmpty } from "./utils/isChatEmpty";

const CONFIG_OPTIONS_GRACE_MS = 1000;
const BANNER_SPACE = 36;

export type ChatAttachment = Omit<ChatAttachmentPart, "type">;

export interface ChatSessionViewHandle {
	send: (text: string, attachments?: ChatAttachment[]) => Promise<void>;
}

interface ChatSessionViewProps {
	sessionId: string;
	/** The chat whose stored copy shows until this one loads: a resumed chat's is the chat it replaced. */
	storedSessionId: string;
	/** A cloud box: its stored copy shows, and its wake shows no connection state. */
	cloud: boolean;
	/** Turning true cuts a waiting first load short. */
	hostReady?: boolean;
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
	hostUrl: string;
	onOpenSession: (sessionId: string) => void;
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
		storedSessionId,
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
		onTap,
		pullRequestChip,
		onOpenPullRequests,
		cloud,
		hostReady,
		fresh = false,
		onFreshEnd,
	},
	ref,
) {
	const { t } = useLingui();
	const { organizationId, machineId } = host;
	const client = useMemo(
		() =>
			createChatSessionClient({
				sessionId,
				host: { organizationId, machineId },
				hostUrl,
			}),
		[sessionId, organizationId, machineId, hostUrl],
	);
	useEffect(() => () => client.close(), [client]);

	const chat = useChatSession({ client, hostReady });
	const steerByDefault = useChatSendMode() === "steer";
	const stored = useStoredChatSnapshot({
		workspaceId: cloud ? workspaceId : null,
		sessionId: storedSessionId,
		kind: "chat",
	});
	const history = useStoredHistory(stored.snapshot, chat.snapshot);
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
	const shown = placeholder && showPlaceholder ? placeholder : history;
	useEffect(() => {
		if (chrome.launch === "done" || chrome.launch === "lost")
			onLaunchEnd?.(chrome.launch === "lost");
	}, [chrome.launch, onLaunchEnd]);
	const { clientIds: pendingIds, keepClientId } = usePendingPrompts({
		held: holdPendingPrompts,
		onSent: onPendingPromptsSent,
		prompts: pendingPrompts,
		ready: chat.status === "ready",
		sendPrompt: chat.sendPrompt,
	});
	const sentOutbox = chat.outbox;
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
	const { textRows, positions, replyEnds, openActivity } = useChatTranscript(
		shown,
		outbox,
		workspaceId,
	);
	useTranscriptCommitLog("live", textRows.length);
	const [dockHeight, setDockHeight] = useState(0);
	const listKey = textRows.length === 0 ? "empty" : "rows";
	const [drawnKey, setDrawnKey] = useState<string | null>(null);
	const listLoaded = drawnKey === listKey;
	const queued = useQueuedPrompts(chat.snapshot);
	const session = chat.snapshot.session;
	const starting = session?.status === "starting";
	const queuePaused = session?.queuePaused === true;
	const queuePausedByShutdown = session?.queuePausedByShutdown === true;
	const queueControls = session?.queueControls === true;
	const harness = session?.harness;
	const turnId = runningTurnId(chat.snapshot.turns);

	const hasPendingLaunch = usePendingChatLaunchStore(
		(state) => sessionId in state.bySessionId,
	);
	const launchStarted = useRef(false);
	const [launching, setLaunching] = useState(false);
	const configOptions = session?.configOptions;
	const agentStatus = session?.status;
	useEffect(() => {
		if (!hasPendingLaunch || launchStarted.current) return;
		if (chat.status !== "ready") return;
		const run = async (options: NonNullable<typeof configOptions>) => {
			launchStarted.current = true;
			const launch = usePendingChatLaunchStore.getState().take(sessionId);
			if (!launch) return;
			setLaunching(true);
			for (const selection of launchConfigSelections(options, launch)) {
				await chat
					.setConfigOption(selection.configId, selection.value)
					.catch(() => {});
			}
			if (launch.content.length > 0) chat.sendPrompt(launch.content);
			setLaunching(false);
		};
		if (configOptions) {
			void run(configOptions);
			return;
		}
		if (agentStatus !== "idle") return;
		const timer = setTimeout(() => void run([]), CONFIG_OPTIONS_GRACE_MS);
		return () => clearTimeout(timer);
	}, [hasPendingLaunch, chat, configOptions, agentStatus, sessionId]);

	const failAlert = useCallback(
		(title: string) => (cause: unknown) => Alert.alert(title, errorCopy(cause)),
		[],
	);

	const { respondToApproval } = chat;
	const loaded = chat.status === "ready";
	const onRespond = useCallback(
		(approvalId: string, decision: Decision) =>
			loaded
				? respondToApproval(approvalId, decision).catch(
						failAlert(t({ message: "Could not answer the agent" })),
					)
				: Promise.resolve(),
		[respondToApproval, loaded, failAlert, t],
	);

	const stop = useCallback(() => {
		if (!turnId || !loaded) return;
		void chat
			.cancelTurn(turnId, { pauseQueue: true })
			.catch(failAlert(t({ message: "Could not stop the agent" })));
	}, [chat, turnId, loaded, failAlert, t]);

	const branchFrom = useCallback(
		(itemId: string) => {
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
	const resumeQueue = useCallback(
		() =>
			void chat
				.resumeQueue()
				.catch(failAlert(t({ message: "Could not resume" }))),
		[chat, failAlert, t],
	);

	const actions = {
		selectMode,
		stop,
		steerQueued,
		removeQueued,
		resumeQueue,
	};
	const actionsRef = useRef(actions);
	actionsRef.current = actions;
	useEffect(() => {
		useActiveChatStore.getState().publish(sessionId, {
			modes,
			currentModeId: pendingModeId ?? confirmedModeId,
			running: turnId !== null,
			queued,
			queuePaused,
			queuePausedByShutdown,
			queueControls,
			selectMode: (modeId) => actionsRef.current.selectMode(modeId),
			stop: () => actionsRef.current.stop(),
			steerQueued: (itemId) => actionsRef.current.steerQueued(itemId),
			removeQueued: (itemId) => actionsRef.current.removeQueued(itemId),
			resumeQueue: () => actionsRef.current.resumeQueue(),
		});
	}, [
		sessionId,
		modes,
		pendingModeId,
		confirmedModeId,
		turnId,
		queued,
		queuePaused,
		queuePausedByShutdown,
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
				const pending = loaded
					? approvals.filter((approval) => !approval.parentItemId)
					: [];
				const [question] = pending;
				const answer =
					pending.length === 1 && question
						? composerAnswer(question, content)
						: null;
				if (question && answer) {
					await chat.respondToApproval(question.id, answer);
					return;
				}
				for (const approval of pending) {
					void chat
						.respondToApproval(approval.id, { type: "cancel" })
						.catch(() => {});
				}
				chat.sendPrompt(
					content,
					promptSteer({
						runningTurnId: turnId,
						hasPendingApproval: pending.length > 0,
						steer: steerByDefault,
						softDefault: true,
					}),
				);
			},
		}),
		[chat, approvals, loaded, turnId, steerByDefault],
	);

	const router = useRouter();
	const headerHeight = useHeaderHeight();

	const renderRow = useCallback(
		({ item: { row, text }, index }: { item: TextRow; index: number }) => (
			<ChatTranscriptRow
				harness={harness}
				hostUrl={hostUrl}
				isLastReply={replyEnds.has(row.key)}
				items={shown.items}
				onDiscardPrompt={chat.discardPrompt}
				onLongPressMessage={showPlaceholder ? undefined : branchFrom}
				onOpenActivity={openActivity}
				onRespond={onRespond}
				onRetryPrompt={chat.retryPrompt}
				position={positions[index] ?? "single"}
				row={row}
				sessionId={sessionId}
				text={text}
			/>
		),
		[
			sessionId,
			harness,
			hostUrl,
			chat,
			shown,
			onRespond,
			branchFrom,
			showPlaceholder,
			positions,
			replyEnds,
			openActivity,
		],
	);

	const [rowsShown, setRowsShown] = useState(false);
	const loader = chatLoader({
		rows: textRows.length,
		shown: rowsShown,
		loading: !loaded || chat.history === "retrying" || starting,
		fresh,
	});
	if (listLoaded && textRows.length > 0 && !rowsShown) setRowsShown(true);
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
			<ItemBodiesProvider requestItemBodies={chat.requestItemBodies}>
				<View className="flex-1" {...tapHandlers}>
					<Conversation
						contentContainerStyle={{
							paddingTop: headerHeight + 16 + (banner ? BANNER_SPACE : 0),
							paddingHorizontal: columnInset,
						}}
						data={textRows}
						key={listKey}
						keyExtractor={({ row }) => row.key}
						ListHeaderComponent={
							chat.hasOlder ? (
								<Pressable
									accessibilityRole="button"
									className="bg-secondary mb-4 self-center rounded-full px-3.5 py-1.5 active:opacity-70"
									onPress={() => void chat.loadOlder()}
								>
									<Text className="text-foreground text-xs font-medium">
										<Trans>Load earlier messages</Trans>
									</Text>
								</Pressable>
							) : null
						}
						ListFooterComponent={<View style={{ height: dockHeight + 8 }} />}
						keyboardDismissMode="interactive"
						onLoad={() => setDrawnKey(listKey)}
						renderItem={renderRow}
					>
						<StickToBottom inset={dockHeight} />
						<ScrollToBottom />
					</Conversation>
					{!listLoaded && textRows.length > 0 ? (
						<RowsBeforeLayout
							paddingBottom={dockHeight + 8}
							paddingHorizontal={columnInset}
							paddingTop={headerHeight + 16 + (banner ? BANNER_SPACE : 0)}
							renderRow={renderRow}
							rows={textRows}
						/>
					) : null}
				</View>
			</ItemBodiesProvider>
			<ChatLoadState empty={loader.empty} loading={loader.loading} />
			{isChatEmpty({
				loaded,
				history: chat.history,
				rowCount: textRows.length,
				launching: hasPendingLaunch || launching || starting,
				queuedCount: queued.length,
				sessionStatus: session?.status,
				fresh,
			}) ? (
				<ChatEmptyState />
			) : null}
			<View
				className="absolute inset-x-0 bottom-0 gap-2 pb-2"
				style={{ paddingHorizontal: columnInset - 4 }}
				onLayout={(event) => setDockHeight(event.nativeEvent.layout.height)}
				pointerEvents="box-none"
			>
				{pullRequestChip || queued.length > 0 ? (
					<View
						className="flex-row flex-wrap gap-2"
						pointerEvents="box-none"
						style={{ paddingRight: DOCK_CHIP_HEIGHT + 8 }}
					>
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
					</View>
				) : null}
			</View>
		</View>
	);
});
