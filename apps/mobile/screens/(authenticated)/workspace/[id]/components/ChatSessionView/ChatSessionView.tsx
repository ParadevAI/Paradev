import { Trans, useLingui } from "@lingui/react/macro";
import {
	composerAnswer,
	deriveQueuedPrompts,
	launchConfigSelections,
	runningTurnId,
} from "@superset/chat/core";
import type { Decision, UserContent } from "@superset/chat/protocol";
import {
	ItemBodiesProvider,
	useApprovals,
	useChatSession,
	usePendingPrompts,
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
import { usePendingChatLaunchStore } from "@/screens/(authenticated)/stores/pendingChatLaunchStore";
import { type TextRow, useChatTranscript } from "../../hooks/useChatTranscript";
import type { PullRequestDiffstat } from "../../hooks/usePullRequestDiffstat";
import { useStoredChatSnapshot } from "../../hooks/useStoredChatSnapshot";
import { useTapHandlers } from "../../hooks/useTapHandlers";
import { useActiveChatStore } from "../../stores/activeChatStore";
import {
	type PendingConfigValue,
	withPendingConfig,
} from "../../utils/chatConfig";
import { pendingOutbox } from "../../utils/pendingOutbox";
import {
	PULL_REQUEST_STATUS,
	type PullRequestStatus,
} from "../../utils/pullRequest";
import { ChatTranscriptRow } from "../ChatTranscriptRow";
import { Diffstat } from "../Diffstat";
import { ChatLoadState } from "./components/ChatLoadState";
import { DOCK_CHIP_HEIGHT, DockChip } from "./components/DockChip";
import { ScrollToBottom } from "./components/ScrollToBottom";
import { StickToBottom } from "./components/StickToBottom";
import { clearQueue } from "./utils/clearQueue";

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

	const chat = useChatSession({ client });
	const stored = useStoredChatSnapshot({
		workspaceId,
		sessionId: storedSessionId,
		kind: "chat",
		fetch: false,
	});
	const shown = useStoredHistory(stored.snapshot, chat.snapshot);
	usePendingPrompts({
		held: holdPendingPrompts,
		onSent: onPendingPromptsSent,
		prompts: pendingPrompts,
		ready: chat.status === "ready",
		sendPrompt: chat.sendPrompt,
	});
	const outbox = useMemo(
		() =>
			pendingPrompts.length === 0
				? chat.outbox
				: [...chat.outbox, ...pendingOutbox(pendingPrompts)],
		[chat.outbox, pendingPrompts],
	);
	const { textRows, positions, replyEnds, openActivity } = useChatTranscript(
		shown,
		outbox,
		workspaceId,
	);
	const [dockHeight, setDockHeight] = useState(0);
	const queued = useMemo(
		() => deriveQueuedPrompts(chat.snapshot),
		[chat.snapshot],
	);
	const session = chat.snapshot.session;
	const queuePaused = session?.queuePaused === true;
	const queuePausedByShutdown = session?.queuePausedByShutdown === true;
	const queueControls = session?.queueControls === true;
	const harness = session?.harness;
	const turnId = runningTurnId(chat.snapshot.turns);

	const hasPendingLaunch = usePendingChatLaunchStore(
		(state) => sessionId in state.bySessionId,
	);
	const launchStarted = useRef(false);
	const configOptions = session?.configOptions;
	const agentStatus = session?.status;
	useEffect(() => {
		if (!hasPendingLaunch || launchStarted.current) return;
		if (chat.status !== "ready") return;
		const run = async (options: NonNullable<typeof configOptions>) => {
			launchStarted.current = true;
			const launch = usePendingChatLaunchStore.getState().take(sessionId);
			if (!launch) return;
			for (const selection of launchConfigSelections(options, launch)) {
				await chat
					.setConfigOption(selection.configId, selection.value)
					.catch(() => {});
			}
			if (launch.content.length > 0) chat.sendPrompt(launch.content);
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

	const [pendingConfig, setPendingConfig] = useState<
		Record<string, PendingConfigValue>
	>({});
	useEffect(() => {
		setPendingConfig((pending) => {
			const unsettled = Object.entries(pending).filter(
				([configId, { from }]) =>
					configOptions?.find((option) => option.id === configId)
						?.currentValue === from,
			);
			return unsettled.length === Object.keys(pending).length
				? pending
				: Object.fromEntries(unsettled);
		});
	}, [configOptions]);
	const shownConfigOptions = useMemo(
		() => withPendingConfig(configOptions ?? [], pendingConfig),
		[configOptions, pendingConfig],
	);
	const setConfigOption = useCallback(
		(configId: string, value: string) => {
			const from = configOptions?.find(
				(option) => option.id === configId,
			)?.currentValue;
			setPendingConfig((pending) => ({
				...pending,
				[configId]: { value, from },
			}));
			void chat.setConfigOption(configId, value).catch((cause: unknown) => {
				setPendingConfig(({ [configId]: _failed, ...pending }) => pending);
				failAlert(t({ message: "Could not change the setting" }))(cause);
			});
		},
		[chat, configOptions, failAlert, t],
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
		(itemId: string, content: UserContent[]) =>
			void chat
				.updateQueuedPrompt(itemId, content)
				.catch(failAlert(t({ message: "Couldn't update the queue" }))),
		[chat, failAlert, t],
	);
	const resumeQueue = useCallback(
		() =>
			void chat
				.resumeQueue()
				.catch(failAlert(t({ message: "Could not resume" }))),
		[chat, failAlert, t],
	);

	const clearQueued = useCallback(
		() =>
			void clearQueue(
				queued.map((prompt) => prompt.id),
				chat.removeQueuedPrompt,
			).catch(failAlert(t({ message: "Couldn't update the queue" }))),
		[chat, queued, failAlert, t],
	);

	const actions = {
		selectMode,
		setConfigOption,
		stop,
		steerQueued,
		removeQueued,
		updateQueued,
		resumeQueue,
		clearQueued,
	};
	const actionsRef = useRef(actions);
	actionsRef.current = actions;
	useEffect(() => {
		useActiveChatStore.getState().publish(sessionId, {
			modes,
			currentModeId: pendingModeId ?? confirmedModeId,
			configOptions: shownConfigOptions,
			running: turnId !== null,
			queued,
			queuePaused,
			queuePausedByShutdown,
			queueControls,
			selectMode: (modeId) => actionsRef.current.selectMode(modeId),
			setConfigOption: (configId, value) =>
				actionsRef.current.setConfigOption(configId, value),
			stop: () => actionsRef.current.stop(),
			steerQueued: (itemId) => actionsRef.current.steerQueued(itemId),
			removeQueued: (itemId) => actionsRef.current.removeQueued(itemId),
			updateQueued: (itemId, content) =>
				actionsRef.current.updateQueued(itemId, content),
			resumeQueue: () => actionsRef.current.resumeQueue(),
			clearQueue: () => actionsRef.current.clearQueued(),
		});
	}, [
		sessionId,
		modes,
		pendingModeId,
		confirmedModeId,
		shownConfigOptions,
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
					pending.length > 0 && turnId ? { expectedTurnId: turnId } : undefined,
				);
			},
		}),
		[chat, approvals, loaded, turnId],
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
				onLongPressMessage={branchFrom}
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
			positions,
			replyEnds,
			openActivity,
		],
	);

	const tapHandlers = useTapHandlers(onTap);
	const columnInset = useColumnInset(16);

	const banner =
		session?.status === "dead"
			? t({ message: "This chat has ended." })
			: chat.connection !== "open" && chat.status === "ready"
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
						renderItem={renderRow}
					>
						<StickToBottom inset={dockHeight} />
						<ScrollToBottom />
					</Conversation>
				</View>
			</ItemBodiesProvider>
			<ChatLoadState
				empty={textRows.length === 0}
				loading={!loaded || chat.history === "retrying"}
			/>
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
