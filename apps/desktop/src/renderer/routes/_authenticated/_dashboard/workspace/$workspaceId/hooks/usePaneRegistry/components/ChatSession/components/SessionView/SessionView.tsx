import { useLingui } from "@lingui/react/macro";
import type { SessionClient } from "@superset/chat/client";
import {
	buildChatHandoffTranscript,
	copiedTurnCount,
	deriveQueuedPrompts,
	editableMessageIds,
	runningTurnId as findRunningTurnId,
	foregroundSubagents,
	isBlockingApproval,
	latestSessionUsage,
	type OutboxEntry,
	type PromptSteer,
	presetForAnyHarness,
	rewindTranscript,
	type SessionSnapshot,
	settledToolCalls,
	userMessageText,
} from "@superset/chat/core";
import type {
	AvailableCommand,
	Decision,
	SessionConfigOption,
	SessionState,
	UserContent,
	UserMessage,
} from "@superset/chat/protocol";
import { notRunningSessionId } from "@superset/chat/protocol";
import {
	useApprovals,
	useChatSession,
	usePendingPrompts,
	useStoredHistory,
	useTimeline,
} from "@superset/chat/react";
import { ComposerDropZone } from "@superset/chat-ui/ComposerDropZone";
import { MessageScroller } from "@superset/chat-ui/MessageScroller";
import type { ComposerDraft } from "@superset/chat-ui/PromptInput";
import { ChatHistorySidebarScroller } from "@superset/ui/chat-history-sidebar";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { workspaceTrpc } from "@superset/workspace-client";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { env } from "renderer/env.renderer";
import type { TerminalAgentBinding } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useWorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { useChatSendMode } from "renderer/hooks/useChatSendMode";
import { usePluginMentionOptions } from "renderer/hooks/usePluginMentionOptions";
import { useStableList } from "renderer/hooks/useStableList";
import { authClient } from "renderer/lib/auth-client";
import { useWorkspaceEnvironmentDetails } from "renderer/routes/_authenticated/_dashboard/hooks/useWorkspaceEnvironment";
import { useChatTurnSnapshotsEnabled } from "renderer/stores/chat-turn-snapshots";
import type { OpenFile } from "../../../../../../types";
import {
	ChatPaneActionsProvider,
	type OpenDiff,
	type OpenLink,
	type OpenPage,
	type TurnChangesSource,
} from "../../providers/ChatPaneActionsProvider";
import { TurnFailureActionsProvider } from "../../providers/TurnFailureActionsProvider";
import type { ChatEditRequest, ChatForkTarget } from "../../types";
import { filesChangedFrom } from "../../utils/filesChangedFrom";
import { heldOutboxEntries } from "../../utils/heldOutboxEntries";
import { modelDisplayName } from "../../utils/modelDisplayName";
import { promptHistory } from "../../utils/promptHistory";
import { railMessages } from "../../utils/railMessages";
import { setupNotice } from "../../utils/setupNotice";
import { splitOutbox } from "../../utils/splitOutbox";
import { type StartFailure, startFailure } from "../../utils/startFailure";
import { unrunPrompt } from "../../utils/unrunPrompt";
import {
	type AgentChoice,
	type AgentSwitcher,
	Composer,
	type ComposerHandle,
	prependToDraft,
} from "../Composer";
import { EnvironmentSetupNotice } from "../EnvironmentSetupNotice";
import { SessionHeader } from "../SessionHeader";
import { SubagentView } from "../SubagentView";
import { Transcript, type TranscriptHandle } from "../Transcript";
import { useChildrenByParent } from "../Transcript/hooks/useChildrenByParent";
import { NestedItemsProvider } from "../Transcript/providers/NestedItemsProvider";
import { SessionModeProvider } from "../Transcript/providers/SessionModeProvider";
import {
	TranscriptPluginsProvider,
	workspacePluginAccess,
} from "../Transcript/providers/TranscriptPluginsProvider";
import type { AccountSwitch, SwitchAccount } from "../UsageAccountMenu";
import {
	type DrawerExit,
	WorkDrawer,
	type WorkDrawerHandle,
} from "../WorkDrawer";
import { AccountLimitNotice } from "./components/AccountLimitNotice";
import { ComposerChips } from "./components/ComposerChips";
import { HistoryNotice } from "./components/HistoryNotice";
import { OptionalQuestions } from "./components/OptionalQuestions";
import { SetupRunningNotice } from "./components/SetupRunningNotice";
import { SideChatCopyRow } from "./components/SideChatCopyRow";
import { SubagentNotice } from "./components/SubagentNotice";
import { TranscriptLoadState } from "./components/TranscriptLoadState";
import { UsageLimitNotice } from "./components/UsageLimitNotice";
import { useAgentSignIn } from "./hooks/useAgentSignIn";
import { useFailureRecovery } from "./hooks/useFailureRecovery";
import { useLaunchPromptDelivered } from "./hooks/useLaunchPromptDelivered";
import { useMainSend } from "./hooks/useMainSend";
import { useMoveToBackground } from "./hooks/useMoveToBackground";
import { useRestoreUnsentPrompts } from "./hooks/useRestoreUnsentPrompts";
import { useSubagentNavigation } from "./hooks/useSubagentNavigation";
import { useSubagentTarget } from "./hooks/useSubagentTarget";
import { contentDraft } from "./utils/contentDraft";
import { dictationSendTarget } from "./utils/dictationSendTarget";
import { escapeBack } from "./utils/escapeBack";
import { setupEnvironmentId } from "./utils/setupEnvironmentLink";

const RESUME_FOLLOW_PX = 24;
const NO_COMMANDS: AvailableCommand[] = [];
const NO_CONFIG_OPTIONS: SessionConfigOption[] = [];
const NO_APPROVALS: ReturnType<typeof useApprovals> = [];

export function SessionView({
	presetId,
	agentLabel,
	agentSwitch,
	canForkToWorktree,
	chatKey,
	client,
	draftKey,
	headerLeft,
	held,
	storedSnapshot,
	isActive,
	onModeChange,
	pendingPrompts,
	onPendingPromptsSent,
	onLaunchPromptDelivered,
	onFork,
	onSwitchAccount,
	sessionAccount,
	onEditMessage,
	onRestartAndContinue,
	onSessionGone,
	onStartNewChat,
	onUserPrompt,
	onSessionState,
	onStartFailed,
	openDiff,
	openFile,
	openPage,
	openLink,
	getOpenFilePaths,
	onOpenHistory,
	onOpenSideChat,
	terminalId,
	onNewChat,
	workspaceId,
	hostReady,
}: {
	client: SessionClient;
	chatKey: string;
	presetId?: string;
	draftKey: string;
	workspaceId: string;
	terminalId?: string;
	headerLeft?: ReactNode;
	held?: {
		queued: UserContent[][];
		onQueue: (content: UserContent[]) => void;
		/** Already sent, so shown only until the transcript has a user message. */
		launched?: UserContent[];
	};
	isActive?: boolean;
	/** The chat as the database holds it, shown until the host sends the live one. */
	storedSnapshot?: SessionSnapshot | null;
	pendingPrompts: UserContent[][];
	onPendingPromptsSent: () => void;
	onLaunchPromptDelivered?: () => void;
	onSessionState?: (session: SessionState | null) => void;
	/** The agent failed to start, before it answered anything. */
	onStartFailed?: (failure: StartFailure | null) => void;
	/** The mode the user picked, so a resumed session can start in it again. */
	onModeChange?: (modeId: string) => void;
	onSwitchAccount?: SwitchAccount;
	sessionAccount?: TerminalAgentBinding["account"];
	/**
	 * Absent when the agent cannot branch its own session. The transcript is
	 * built here because only this view holds the timeline; a branch into
	 * another worktree cannot resume the session and is told it instead.
	 */
	onFork?: ((target: ChatForkTarget, transcript: string) => void) | undefined;
	canForkToWorktree?: boolean;
	onEditMessage?: (request: ChatEditRequest) => void;
	/** Restarts the agent and sends `prompt` once it is back. */
	onRestartAndContinue?: (prompt: UserContent[]) => Promise<boolean>;
	/** Takes prompts the host refused because the chat's agent is gone; false leaves them to the composer. */
	onSessionGone?: (prompts: UserContent[][]) => boolean;
	/** Resolves false when the new chat could not be started. */
	onStartNewChat?: () => Promise<boolean>;
	/** Called when the user sends a message, as opposed to anything sent for them. */
	onUserPrompt?: () => void;
	/** Names the speaker in a handed-over transcript. */
	agentLabel?: string;
	/** The transcript goes with the switch: the next agent cannot load this session. */
	agentSwitch?: {
		currentPresetId: string;
		agents: AgentChoice[];
		onSwitch: (
			presetId: string,
			model: { id: string; label: string } | null,
			transcript: string,
			currentModeId: string | undefined,
		) => void;
	};
	openFile?: OpenFile;
	openDiff?: OpenDiff;
	openPage?: OpenPage;
	openLink?: OpenLink;
	getOpenFilePaths?: () => ReadonlySet<string>;
	/** Opens the pane header's chat history picker, as `/resume` does. */
	onOpenHistory?: () => void;
	onOpenSideChat?: (question: string) => Promise<boolean>;
	onNewChat?: () => void;
	hostReady?: boolean;
}) {
	const { t } = useLingui();
	const snapshotWorktree = useChatTurnSnapshotsEnabled();
	const session = useChatSession({
		client,
		sendEnabled: held === undefined,
		snapshotWorktree,
		hostReady,
	});
	const composerRef = useRef<ComposerHandle>(null);
	const drawerRef = useRef<WorkDrawerHandle>(null);
	const transcriptRef = useRef<TranscriptHandle>(null);
	const paneRef = useRef<HTMLDivElement>(null);
	const { outbox, discardPrompt } = session;
	const openDraftKey = useRef(draftKey);
	const restoreDraft = useCallback(
		(draft: ComposerDraft, originKey: string) => {
			if (originKey !== openDraftKey.current) {
				prependToDraft(originKey, [draft], originKey === draftKey);
				return;
			}
			composerRef.current?.restoreDraft(draft);
			composerRef.current?.focus();
		},
		[draftKey],
	);
	const sentDrafts = useRef(new Map<string, ComposerDraft>());
	const handedOverDrafts = useRef(new Map<string, ComposerDraft>());
	const draftOf = useCallback(
		(entry: OutboxEntry): ComposerDraft =>
			sentDrafts.current.get(entry.clientId) ??
			handedOverDrafts.current.get(JSON.stringify(entry.content)) ??
			contentDraft(entry.content),
		[],
	);
	useEffect(() => {
		const failed = outbox.filter((entry) => entry.state === "failed");
		if (failed.length === 0) return;
		const gone = failed.filter(
			(entry) => notRunningSessionId(entry.lastError) !== null,
		);
		const handedOver =
			gone.length > 0 &&
			onSessionGone?.(gone.map((entry) => entry.content)) === true;
		const restored = handedOver
			? failed.filter((entry) => !gone.includes(entry))
			: failed;
		for (const entry of failed) {
			discardPrompt(entry.clientId);
			const contentKey = JSON.stringify(entry.content);
			if (restored.includes(entry)) {
				restoreDraft(draftOf(entry), draftKey);
				handedOverDrafts.current.delete(contentKey);
			} else {
				handedOverDrafts.current.set(contentKey, draftOf(entry));
			}
			sentDrafts.current.delete(entry.clientId);
		}
		if (restored.length === 0) return;
		toast.error(
			t({ message: "Couldn't send your message. It's back in the composer." }),
		);
	}, [
		outbox,
		discardPrompt,
		restoreDraft,
		draftOf,
		draftKey,
		onSessionGone,
		t,
	]);
	useEffect(() => {
		const live = new Set(outbox.map((entry) => entry.clientId));
		for (const clientId of sentDrafts.current.keys()) {
			if (!live.has(clientId)) sentDrafts.current.delete(clientId);
		}
	}, [outbox]);
	useRestoreUnsentPrompts(draftKey, outbox, draftOf);
	const shownSnapshot = useStoredHistory(storedSnapshot, session.snapshot);
	const timeline = useTimeline(shownSnapshot, { nestChildItems: true });
	const sideChat = session.snapshot.session?.sideChat;
	const [showsCopied, setShowsCopied] = useState(false);
	const copiedPrompts = session.hasOlder ? undefined : sideChat?.copiedPrompts;
	const shownTimeline = useMemo(
		() =>
			copiedPrompts && !showsCopied
				? timeline.slice(copiedTurnCount(timeline, copiedPrompts))
				: timeline,
		[timeline, copiedPrompts, showsCopied],
	);
	const rail = useStableList(
		useMemo(() => railMessages(shownTimeline), [shownTimeline]),
		(previous, next) =>
			previous.id === next.id &&
			previous.role === next.role &&
			previous.preview === next.preview,
	);
	const approvals = useApprovals(session.snapshot);
	const [selectedQuestionId, selectQuestion] = useState<string | null>(null);
	const harness = session.snapshot.session?.harness;
	const history = useStableList(
		useMemo(() => promptHistory(timeline, harness), [timeline, harness]),
	);

	const configOptions = session.snapshot.session?.configOptions;

	const { clientIds: pendingIds } = usePendingPrompts({
		held: held !== undefined,
		onSent: onPendingPromptsSent,
		prompts: pendingPrompts,
		ready: session.status === "ready",
		sendPrompt: session.sendPrompt,
	});

	const sessionState = session.snapshot.session;
	useEffect(() => {
		onSessionState?.(sessionState ?? null);
	}, [sessionState, onSessionState]);

	const failedStart = useMemo(
		() => (onStartFailed ? startFailure(session.snapshot, outbox) : null),
		[onStartFailed, session.snapshot, outbox],
	);
	useEffect(() => {
		onStartFailed?.(failedStart);
	}, [failedStart, onStartFailed]);

	const runningTurnId = useMemo(
		() => findRunningTurnId(session.snapshot.turns),
		[session.snapshot.turns],
	);
	const runningGroup = useMemo(
		() => timeline.find((group) => group.turnId === runningTurnId),
		[timeline, runningTurnId],
	);
	const liveRefreshKey = useMemo(
		() => settledToolCalls(runningGroup),
		[runningGroup],
	);
	const awaitingBackground = sessionState?.awaitingBackground === true;
	const hiddenSubagents = useMemo(
		() => foregroundSubagents(runningGroup, awaitingBackground),
		[runningGroup, awaitingBackground],
	);
	const turnChanges = useMemo<TurnChangesSource>(
		() => ({
			sessionId: client.sessionId,
			load: (turnId, live, anchorItemIds) =>
				client.getTurnChanges({
					workspaceId,
					turnId,
					live,
					...(anchorItemIds?.length ? { anchorItemIds } : {}),
				}),
			undo: (turnId, paths, anchorItemIds) =>
				client.undoTurnFiles({
					workspaceId,
					turnId,
					paths,
					...(anchorItemIds?.length ? { anchorItemIds } : {}),
				}),
		}),
		[client, workspaceId],
	);
	const worktreePath = workspaceTrpc.workspace.get.useQuery({
		id: workspaceId,
	}).data?.worktreePath;
	const sessionUsage = useMemo(
		() => latestSessionUsage(session.snapshot.turns),
		[session.snapshot.turns],
	);

	const snapshotItems = session.snapshot.items;
	const setupEnvironment = useMemo(() => {
		for (const { item } of snapshotItems.values()) {
			if (item.kind === "user_message") {
				return setupEnvironmentId(
					userMessageText(item as UserMessage),
					env.NEXT_PUBLIC_WEB_URL,
				);
			}
		}
		return null;
	}, [snapshotItems]);
	const {
		environment: workspaceEnvironment,
		workspace,
		config: environmentConfig,
		policyAvailable,
	} = useWorkspaceEnvironmentDetails(workspaceId);
	const { data: authSession } = authClient.useSession();
	useLaunchPromptDelivered(session.snapshot.turns, onLaunchPromptDelivered);
	const queuedPrompts = useStableList(
		useMemo(
			() => deriveQueuedPrompts({ items: snapshotItems }),
			[snapshotItems],
		),
	);

	const focusComposer = useCallback(() => composerRef.current?.focus(), []);
	const insertSetupPrompt = useCallback(
		(prompt: string) => composerRef.current?.insertPrompt(prompt),
		[],
	);
	const quoteInComposer = useCallback(
		(text: string) => composerRef.current?.addQuote(text),
		[],
	);
	const openFind = useCallback(() => transcriptRef.current?.openFind(), []);
	const [revealMessageId, setRevealMessageId] = useState<string | null>(null);
	const clearRevealMessage = useCallback(() => setRevealMessageId(null), []);
	const returnToComposer = useCallback(
		(exit: DrawerExit) => composerRef.current?.returnFocus(exit === "history"),
		[],
	);
	const enterDrawer = useCallback(
		(options: { actionableOnly: boolean }) =>
			drawerRef.current?.focusLast(options) ?? false,
		[],
	);
	const steerFirstQueued = useCallback(
		() => drawerRef.current?.steerFirst(),
		[],
	);
	const timelineRef = useRef(timeline);
	timelineRef.current = timeline;
	const snapshotRef = useRef(session.snapshot);
	snapshotRef.current = session.snapshot;
	const onForkRef = useRef(onFork);
	onForkRef.current = onFork;
	const agentLabelRef = useRef(agentLabel);
	agentLabelRef.current = agentLabel;
	// Every transcript row receives this, so a new identity re-renders them all.
	const forkWithTranscript = useCallback(
		(target: ChatForkTarget) =>
			onForkRef.current?.(
				target,
				buildChatHandoffTranscript(
					timelineRef.current,
					snapshotRef.current,
					agentLabelRef.current ?? "Agent",
				),
			),
		[],
	);
	const agentSwitcher = useMemo<AgentSwitcher | undefined>(
		() =>
			agentSwitch && {
				currentPresetId: agentSwitch.currentPresetId,
				agents: agentSwitch.agents,
				onSwitch: (presetId, model) =>
					agentSwitch.onSwitch(
						presetId,
						model,
						buildChatHandoffTranscript(
							timelineRef.current,
							snapshotRef.current,
							agentLabel ?? "Agent",
						),
						snapshotRef.current.session?.modeId,
					),
			},
		[agentSwitch, agentLabel],
	);
	const {
		cancelTurn,
		controlGoal,
		loadOlder,
		respondToApproval,
		sendPrompt,
		setConfigOption,
		setMode,
		stopBackgroundTask,
	} = session;
	const loaded = session.status === "ready";
	const onRespond = useCallback(
		(approvalId: string, decision: Decision) => {
			if (loaded) void respondToApproval(approvalId, decision);
		},
		[respondToApproval, loaded],
	);
	const onSetMode = useCallback(
		(modeId: string) => {
			onModeChange?.(modeId);
			void setMode(modeId);
		},
		[onModeChange, setMode],
	);
	const editableIdList = useStableList(
		useMemo(
			() => [...editableMessageIds(timeline, harness)],
			[timeline, harness],
		),
	);
	const editableIds = useMemo(() => new Set(editableIdList), [editableIdList]);
	const editable = onEditMessage !== undefined && held === undefined;
	const editMessage = useMemo(
		() =>
			editable && onEditMessage
				? (itemId: string, text: string) => {
						if (runningTurnId) {
							toast.error(
								t({ message: "Stop the agent before you edit a message" }),
							);
							return;
						}
						onEditMessage({
							itemId,
							messageText: text,
							transcript: rewindTranscript(
								timelineRef.current,
								itemId,
								snapshotRef.current,
								agentLabel ?? "Agent",
							),
							filesLeftChanged: filesChangedFrom(
								timelineRef.current,
								itemId,
								snapshotRef.current.items,
							),
						});
					}
				: undefined,
		[editable, onEditMessage, runningTurnId, agentLabel, t],
	);
	const holdPrompt = held?.onQueue;
	const onAnswerFailed = useCallback(
		(draft: ComposerDraft) => {
			restoreDraft(draft, draftKey);
			toast.error(
				t({
					message: "Couldn't send your message. It's back in the composer.",
				}),
			);
		},
		[restoreDraft, draftKey, t],
	);
	const sendKeepingDraft = useCallback(
		(
			content: UserContent[],
			options: PromptSteer | undefined,
			draft: ComposerDraft,
		) => {
			const entry = sendPrompt(content, options);
			sentDrafts.current.set(entry.clientId, draft);
			return entry;
		},
		[sendPrompt],
	);
	const softSteer = useChatSendMode() === "steer";
	const sendApprovals = session.history === "loaded" ? approvals : NO_APPROVALS;
	const onSend = useMainSend({
		approvals: sendApprovals,
		holdPrompt,
		loaded,
		onAnswerFailed,
		onUserPrompt,
		respondToApproval,
		runningTurnId,
		sendPrompt: sendKeepingDraft,
		softSteer,
	});
	const {
		focusedId: focusedSubagentId,
		parentTitle: subagentParentTitle,
		openSubagent,
		goBack,
	} = useSubagentNavigation({
		chatKey,
		items: session.snapshot.items,
	});
	const restoreUnsent = useCallback(
		(content: UserContent[], originKey: string) =>
			restoreDraft(contentDraft(content), originKey),
		[restoreDraft],
	);
	const onStopTask = useCallback(
		(taskId: string) =>
			stopBackgroundTask(taskId)
				.then((stopped) => {
					if (!stopped) throw new Error("the agent did not stop the task");
				})
				.catch((error: unknown) => {
					console.warn("[SessionView] could not stop task", error);
					toast.error(t({ message: "Couldn't stop the background task" }));
				}),
		[stopBackgroundTask, t],
	);
	const onControlGoal = useCallback(
		(control: "pause" | "clear") => {
			void controlGoal(control)
				.catch(() => false)
				.then((done) => {
					if (!done) toast.error(t({ message: "Couldn't update the goal" }));
				});
		},
		[controlGoal, t],
	);
	const subagent = useSubagentTarget({
		client,
		items: session.snapshot.items,
		focusedId: focusedSubagentId,
		draftKey,
		onSend,
		onStop: onStopTask,
		onUnsent: restoreUnsent,
	});
	openDraftKey.current = subagent.draftKey;
	const subagentBackRef = useRef<HTMLButtonElement>(null);
	const subagentBlocked = subagent.target?.blockedBy !== undefined;
	const shownSubagent = useRef<{ id: string | null; blocked: boolean } | null>(
		null,
	);
	useEffect(() => {
		const shown = shownSubagent.current;
		shownSubagent.current = { id: focusedSubagentId, blocked: subagentBlocked };
		const active = document.activeElement;
		const focusLost = active === document.body || !!active?.closest("[inert]");
		if (shown?.id !== focusedSubagentId) {
			if (!isActive && !focusLost && !paneRef.current?.contains(active)) return;
			if (subagentBlocked) subagentBackRef.current?.focus();
			else if (shown) focusComposer();
			return;
		}
		if (subagentBlocked && !shown.blocked && focusLost)
			subagentBackRef.current?.focus();
	}, [focusedSubagentId, focusComposer, subagentBlocked, isActive]);

	const subagentName = subagent.target?.name ?? "";
	const onSubagentDraftBlocked = useCallback(
		(draft: ComposerDraft) => {
			const name = subagentName;
			restoreDraft(draft, draftKey);
			toast.info(
				t({
					message: `${name} can't take messages. Your text is back in the main chat.`,
				}),
			);
		},
		[restoreDraft, draftKey, subagentName, t],
	);

	const onBackgroundSubagent = useMoveToBackground(client);
	const plugins = usePluginMentionOptions({ allMarketplaces: true });
	const childrenByParent = useChildrenByParent(shownSnapshot);
	const nestedItems = useMemo(
		() => ({
			snapshot: shownSnapshot,
			childrenByParent,
			requestItemBodies: session.requestItemBodies,
			respondToApproval: onRespond,
			openSubagent,
			moveToBackground: onBackgroundSubagent,
		}),
		[
			shownSnapshot,
			childrenByParent,
			session.requestItemBodies,
			onRespond,
			openSubagent,
			onBackgroundSubagent,
		],
	);
	const onCancelTurn = useMemo(
		() =>
			loaded && runningTurnId && !awaitingBackground && !held
				? () => void cancelTurn(runningTurnId, { pauseQueue: true })
				: null,
		[loaded, runningTurnId, awaitingBackground, cancelTurn, held],
	);
	const sentOutbox = useMemo(
		() => splitOutbox(session.outbox, runningTurnId !== null),
		[session.outbox, runningTurnId],
	);
	const sendingPrompts = useMemo(
		() =>
			sentOutbox.queue.filter(
				(sending) =>
					!queuedPrompts.some((prompt) => prompt.clientId === sending.clientId),
			),
		[sentOutbox.queue, queuedPrompts],
	);
	const promptQueue = useMemo(
		() => ({
			prompts: queuedPrompts,
			sending: sendingPrompts,
			paused: sessionState?.queuePaused === true,
			pausedByLimit:
				sessionState?.usageLimit !== undefined ||
				sessionState?.queuePausedByLimit === true,
			pausedByShutdown: sessionState?.queuePausedByShutdown === true,
			pausedByRecovery: sessionState?.queuePausedByRecovery === true,
			actionable: sessionState?.queueControls === true,
			remove: session.removeQueuedPrompt,
			resume: session.resumeQueue,
			steer: session.steerQueuedPrompt,
			update: session.updateQueuedPrompt,
		}),
		[
			queuedPrompts,
			sendingPrompts,
			sessionState?.queuePaused,
			sessionState?.usageLimit,
			sessionState?.queuePausedByLimit,
			sessionState?.queuePausedByShutdown,
			sessionState?.queuePausedByRecovery,
			sessionState?.queueControls,
			session.removeQueuedPrompt,
			session.resumeQueue,
			session.steerQueuedPrompt,
			session.updateQueuedPrompt,
		],
	);

	const limit = sessionState?.usageLimit;
	const respondToUsageLimit = session.respondToUsageLimit;
	const limited = limit !== undefined;
	const onResumeGoal = useCallback(async () => {
		try {
			// A prompt sent while the limit stands waits in the paused queue.
			if (limited) await respondToUsageLimit("dismiss");
			sendPrompt([{ type: "text", text: "/goal resume" }]);
		} catch {
			toast.error(t({ message: "Couldn't update the goal" }));
		}
	}, [limited, respondToUsageLimit, sendPrompt, t]);
	const target = useWorkspaceHostTarget(workspaceId);
	const hostUrl = target.status === "ready" ? target.url : null;
	const pluginAccess = workspacePluginAccess(
		target,
		workspace?.createdByUserId,
		authSession?.user.id,
		policyAvailable,
	);
	const sending = outbox.some((entry) => entry.state === "inflight");
	const accountSwitch = useMemo<AccountSwitch | undefined>(() => {
		const preset = harness ? presetForAnyHarness(harness) : undefined;
		if (preset !== "claude" && preset !== "codex") return undefined;
		return {
			agent: preset,
			hostUrl,
			workspaceId,
			sessionAccount,
			onSwitch: sending ? undefined : onSwitchAccount,
		};
	}, [harness, hostUrl, workspaceId, sessionAccount, onSwitchAccount, sending]);
	const usageLimit = useMemo(() => {
		if (!limit) return undefined;
		return {
			limit,
			respond: respondToUsageLimit,
			modelLabel: limit.model
				? modelDisplayName(limit.model, configOptions ?? [])
				: undefined,
		};
	}, [limit, respondToUsageLimit, configOptions]);

	const heldQueued = held?.queued;
	const heldLaunched = held?.launched;
	const heldOutbox = useMemo(
		() =>
			heldOutboxEntries(
				heldQueued ?? [],
				{ launched: heldLaunched, items: snapshotItems },
				heldQueued === pendingPrompts ? pendingIds : [],
			),
		[heldLaunched, heldQueued, snapshotItems, pendingPrompts, pendingIds],
	);
	const transcriptOutbox = useMemo(
		() =>
			heldOutbox.length > 0
				? [...sentOutbox.transcript, ...heldOutbox]
				: sentOutbox.transcript,
		[sentOutbox.transcript, heldOutbox],
	);
	const booting = sessionState?.status === "starting";
	const openModelPicker = useCallback(
		() => composerRef.current?.openModelPicker(),
		[],
	);
	const { manualSignIn, openAgentSettings, agentSignIn } =
		useAgentSignIn(presetId);
	const { failureActions, onSetConfigOption, onModelPickerOpenChange } =
		useFailureRecovery({
			client,
			accountSwitch,
			blocked:
				!loaded ||
				booting ||
				held !== undefined ||
				runningTurnId !== null ||
				approvals.some(isBlockingApproval) ||
				outbox.length > 0,
			canSwitchAgent: (agentSwitcher?.agents.length ?? 0) > 1,
			configOptions,
			manualSignIn,
			openAgentSettings,
			agentSignIn,
			lastPrompt: unrunPrompt(timeline),
			onRestartAndContinue,
			onStartNewChat,
			openModelPicker,
			sendPrompt,
			setConfigOption,
		});
	const composerQueue = held ? undefined : promptQueue;
	const drawerQueue = subagent.target === undefined ? composerQueue : undefined;

	const shownSetupNotice =
		subagent.target === undefined
			? setupNotice(workspaceEnvironment, authSession?.user?.id, {
					targetEnvironmentId: setupEnvironment,
					turnRunning: runningTurnId !== null,
					waitsForUser: approvals.some(isBlockingApproval),
					hasMessages:
						!loaded || timeline.length > 0 || transcriptOutbox.length > 0,
				})
			: null;

	const subagentNotice = subagent.target && (
		<SubagentNotice
			agentLabel={agentLabel}
			backRef={subagentBackRef}
			onBack={goBack}
			parentTitle={subagentParentTitle}
			target={subagent.target}
		/>
	);
	const usageLimitNotice = usageLimit && !held && (
		<UsageLimitNotice
			accountSwitch={accountSwitch}
			limit={usageLimit.limit}
			modelLabel={usageLimit.modelLabel}
			onRespond={usageLimit.respond}
		/>
	);
	const goal =
		focusedSubagentId || sessionState?.status === "dead"
			? undefined
			: sessionState?.goal;
	const showOptionalQuestions =
		loaded && !focusedSubagentId && session.history === "loaded";
	const setupRunningNotice = shownSetupNotice === "running" && (
		<SetupRunningNotice />
	);

	// w-full because the pane lays its children out in a row: without it this
	// sizes to its content and leaves the right of the pane empty.
	return (
		<ChatPaneActionsProvider
			openQuestion={showOptionalQuestions ? selectQuestion : undefined}
			sessionId={client.sessionId}
			editMessage={editMessage}
			editableMessageIds={editableIds}
			openDiff={openDiff}
			turnChanges={turnChanges}
			openFile={openFile}
			openPage={openPage}
			openLink={openLink}
			getOpenFilePaths={getOpenFilePaths}
			workspaceId={workspaceId}
			worktreePath={worktreePath}
		>
			<ComposerDropZone
				className="flex h-full min-h-0 w-full min-w-0 flex-col"
				onKeyDown={escapeBack(focusedSubagentId ? goBack : undefined)}
				ref={paneRef}
			>
				{/* Only worth a row when it carries a control: the pane header above
				    already names the agent, and harness/status/connection repeated
				    under it read louder than the transcript. */}
				{headerLeft && (
					<SessionHeader
						connection={session.connection}
						left={headerLeft}
						session={session.snapshot.session}
					/>
				)}
				{session.history !== "loaded" && (
					<HistoryNotice
						failed={session.history === "failed"}
						onRetry={session.retryHistory}
					/>
				)}
				<MessageScroller.Provider
					autoScroll
					defaultScrollPosition="end"
					scrollEdgeThreshold={RESUME_FOLLOW_PX}
					scrollPreviousItemPeek={0}
				>
					<div className="@container relative flex min-h-0 flex-1">
						<SessionModeProvider value={sessionState?.modeId}>
							<TranscriptPluginsProvider
								value={plugins}
								items={shownSnapshot.items}
								codexEmail={
									sessionAccount?.agent === "codex"
										? sessionAccount.email
										: undefined
								}
								access={pluginAccess}
								environmentConfig={environmentConfig}
							>
								<NestedItemsProvider value={nestedItems}>
									{focusedSubagentId ? (
										<SubagentView
											itemId={focusedSubagentId}
											queued={subagent.queued}
										/>
									) : (
										<TurnFailureActionsProvider value={failureActions}>
											<Transcript
												approvals={approvals}
												canForkToWorktree={canForkToWorktree}
												groups={shownTimeline}
												leadOpen={showsCopied}
												lead={
													copiedPrompts ? (
														<SideChatCopyRow
															expanded={showsCopied}
															onToggle={() => setShowsCopied((shown) => !shown)}
															title={sideChat?.title}
														/>
													) : undefined
												}
												hasOlder={session.hasOlder}
												isActive={isActive}
												onCloseFind={focusComposer}
												onFork={onFork ? forkWithTranscript : undefined}
												onLoadOlder={loadOlder}
												onRequestItemBodies={session.requestItemBodies}
												onRespond={onRespond}
												onMessageRevealed={clearRevealMessage}
												onQuote={quoteInComposer}
												outbox={transcriptOutbox}
												ref={transcriptRef}
												revealMessageId={revealMessageId}
												sessionId={client.sessionId}
												snapshot={shownSnapshot}
											/>
										</TurnFailureActionsProvider>
									)}
								</NestedItemsProvider>
							</TranscriptPluginsProvider>
						</SessionModeProvider>
						{!focusedSubagentId && (
							<TranscriptLoadState
								empty={timeline.length === 0 && transcriptOutbox.length === 0}
								loading={!loaded}
							/>
						)}
						{!focusedSubagentId && rail.length > 1 && (
							<ChatHistorySidebarScroller
								className="absolute inset-y-0 left-0 my-auto hidden h-fit max-h-full flex-col pl-3 @[56rem]:flex"
								messages={rail}
								onMessageSelect={setRevealMessageId}
							/>
						)}
					</div>
				</MessageScroller.Provider>
				{!focusedSubagentId && (
					<ComposerChips
						backgroundTasks={sessionState?.backgroundTasks}
						hiddenSubagents={hiddenSubagents}
						liveRefreshKey={liveRefreshKey}
						onMoveToBackground={onBackgroundSubagent}
						onOpenSubagent={openSubagent}
						onStopTask={onStopTask}
						runningTurnId={runningTurnId}
						sessionId={client.sessionId}
						terminalId={terminalId}
					/>
				)}
				{showOptionalQuestions && (
					<OptionalQuestions
						approvals={sendApprovals}
						items={session.snapshot.items}
						activeTurnId={isActive ? runningTurnId : null}
						onRespond={onRespond}
						selectedId={selectedQuestionId}
						onSelect={selectQuestion}
					/>
				)}
				{shownSetupNotice === "offer" && (
					<EnvironmentSetupNotice
						workspaceId={workspaceId}
						onSetUp={insertSetupPrompt}
					/>
				)}
				{!usageLimitNotice && terminalId && (
					<AccountLimitNotice
						terminalId={terminalId}
						workspaceId={workspaceId}
					/>
				)}
				<WorkDrawer
					notice={
						subagentNotice || usageLimitNotice ? (
							<>
								{subagentNotice}
								{usageLimitNotice && (
									<div
										className={cn(
											subagentNotice && "border-border/60 border-t",
										)}
									>
										{usageLimitNotice}
									</div>
								)}
							</>
						) : undefined
					}
					status={setupRunningNotice || undefined}
					onExit={returnToComposer}
					paneRef={paneRef}
					queue={drawerQueue}
					ref={drawerRef}
				/>
				<Composer
					placeholder={
						sideChat ? t({ message: "Ask a quick question" }) : undefined
					}
					presetId={presetId}
					sessionId={client.sessionId}
					agentSwitcher={agentSwitcher}
					availableCommands={sessionState?.availableCommands ?? NO_COMMANDS}
					configOptions={sessionState?.configOptions ?? NO_CONFIG_OPTIONS}
					onSetConfigOption={onSetConfigOption}
					onModelPickerOpenChange={onModelPickerOpenChange}
					modes={sessionState?.availableModes}
					currentModeId={sessionState?.modeId}
					onSetMode={onSetMode}
					goal={goal}
					onControlGoal={onControlGoal}
					onResumeGoal={onResumeGoal}
					draftKey={subagent.draftKey}
					dictationSendTarget={dictationSendTarget({
						draftKey: subagent.draftKey,
						session: sessionState,
						loaded,
						held: !!holdPrompt,
						steer: softSteer,
						runningTurnId: subagent.target ? null : runningTurnId,
						approvals: subagent.target ? NO_APPROVALS : sendApprovals,
					})}
					draftPersisted={subagent.target === undefined}
					inputRef={composerRef}
					history={history}
					isActive={isActive}
					onCancelTurn={onCancelTurn}
					escapeGoesBack={focusedSubagentId !== null}
					onEnterDrawer={enterDrawer}
					onSteerQueued={subagent.target ? undefined : steerFirstQueued}
					onSend={subagent.onSend}
					target={subagent.target}
					onDraftBlocked={subagent.target ? onSubagentDraftBlocked : undefined}
					onOpenHistory={onOpenHistory}
					sessionUsage={sessionUsage}
					turnRunning={runningTurnId !== null}
					promptPending={heldOutbox.length > 0}
					awaitingBackground={awaitingBackground}
					terminalId={terminalId}
					agentLabel={agentLabel}
					onNewChat={onNewChat}
					onFork={onFork ? forkWithTranscript : undefined}
					onOpenSideChat={onOpenSideChat}
					canForkToWorktree={canForkToWorktree}
					onOpenFind={focusedSubagentId ? undefined : openFind}
					workspaceId={workspaceId}
				/>
			</ComposerDropZone>
		</ChatPaneActionsProvider>
	);
}
