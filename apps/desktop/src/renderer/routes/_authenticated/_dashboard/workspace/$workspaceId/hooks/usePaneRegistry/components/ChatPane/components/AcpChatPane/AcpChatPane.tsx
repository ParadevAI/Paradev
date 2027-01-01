import { Trans, useLingui } from "@lingui/react/macro";
import { createWhenReachable } from "@superset/chat/client";
import { acpHarnessForPreset, isUnrestrictedMode } from "@superset/chat/core";
import { AGENT_DEFAULT_MODE, type UserContent } from "@superset/chat/protocol";
import { useSessionGoneHandoff } from "@superset/chat/react";
import { errorMessage } from "@superset/i18n/errors";
import { getAgentModelSupport } from "@superset/shared/agent-models";
import { hostRemembersChatSelections } from "@superset/shared/host-version";
import {
	buildChatRewindPrompt,
	buildChatSessionHandoffPrompt,
} from "@superset/shared/session-handoff";
import { alert } from "@superset/ui/atoms/Alert";
import { toast } from "@superset/ui/sonner";
import { useWorkspaceClient } from "@superset/workspace-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHostServiceInfo } from "renderer/hooks/host-service/useHostServiceInfo";
import { useTerminalAgentBindings } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useWorkspaceEvent } from "renderer/hooks/host-service/useWorkspaceEvent";
import { useWorkspaceTerminalSessions } from "renderer/hooks/host-service/useWorkspaceTerminalSessions";
import { useAgentConfigs } from "renderer/hooks/useAgentConfigs";
import { useAgentModelCatalog } from "renderer/hooks/useAgentModelCatalog";
import { useHostChatPresets } from "renderer/hooks/useHostChatSupport";
import { readPresetChoice } from "renderer/hooks/usePresetChoice";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	isCodingAgentId,
	useAgentInstallRunning,
} from "renderer/routes/_authenticated/components/CodingAgentSetup";
import {
	EFFORT_STORAGE_KEY,
	MODEL_STORAGE_KEY,
} from "renderer/routes/_authenticated/components/DashboardNewWorkspaceModal/components/DashboardNewWorkspaceForm/PromptGroup/types";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useChatTurnSnapshotsEnabled } from "renderer/stores/chat-turn-snapshots";
import { StoredChatTranscript } from "../../../../../../components/StoredChatTranscript";
import type { OpenFile } from "../../../../../../types";
import { isChatSessionReopened } from "../../../../../../utils/closedChatSessions";
import { saveLastChatAgent } from "../../../../../../utils/lastChatAgent";
import { useForkChatSession } from "../../../../hooks/useForkChatSession";
import { chatDraftKey } from "../../../../utils/chatDraftKey";
import {
	forgetSavedChatMode,
	freshStartMode,
	readSavedChatMode,
} from "../../../../utils/savedChatMode";
import { PendingPromptsView } from "../../../ChatSession/components/PendingPromptsView";
import { SessionView } from "../../../ChatSession/components/SessionView";
import { useSessionClient } from "../../../ChatSession/hooks/useSessionClient";
import type {
	OpenDiff,
	OpenLink,
	OpenPage,
} from "../../../ChatSession/providers/ChatPaneActionsProvider";
import type {
	ChatEditRequest,
	ChatForkTarget,
} from "../../../ChatSession/types";
import { carryReaderPosition } from "../../../ChatSession/utils/carriedReaderPosition";
import type { StartFailure } from "../../../ChatSession/utils/startFailure";
import { useForkChat } from "../../hooks/useForkChat";
import { AcpRecovery } from "./components/AcpRecovery";
import { AgentMissingCard } from "./components/AgentMissingCard";
import { CloudLaunchStatus } from "./components/CloudLaunchStatus";
import { DraftChat } from "./components/DraftChat";
import { MoveProgress } from "./components/MoveProgress";
import { useChatSessionLiveness } from "./hooks/useChatSessionLiveness";
import { useCloudLaunchHold } from "./hooks/useCloudLaunchHold";
import { useReplacementSession } from "./hooks/useReplacementSession";
import { useSandboxHostReady } from "./hooks/useSandboxHostReady";
import { useStoredChatSnapshot } from "./hooks/useStoredChatSnapshot";
import { chatStartFailure } from "./utils/chatStartFailure";
import { closeChatForAccountSwitch } from "./utils/closeChatForAccountSwitch";
import { loadUnsentPrompts } from "./utils/loadUnsentPrompts";
import { missingCodingAgent } from "./utils/missingCodingAgent";
import {
	type SessionInfo,
	sessionInfoFromState,
} from "./utils/sessionInfoFromState";
import {
	isChatCreateWatched,
	sharedChatCreate,
	watchChatCreate,
} from "./utils/sharedChatCreate";
import { warmTranscript } from "./utils/warmTranscript";

/**
 * A chat bridged to an agent session, resumed by its session id. `agent` comes
 * from the pane: the terminal it may have come from is stopped.
 */
const MAX_RECOVERIES = 3;
const REPLACEMENT_TIMEOUT_MS = 30_000;

export interface AgentSwitchTarget {
	presetId: string;
	label: string;
	model: { id: string; label: string } | null;
	modeId: string | undefined;
	handoffPrompt: string | null;
}

export function AcpChatPane({
	agent,
	awaitingMove,
	onMoveArrived,
	draftId,
	isActive,
	onSessionInfo,
	onPendingPromptsSent,
	onLaunchPromptDelivered,
	onLaunchMoved,
	onLaunchedInTerminal,
	onQueuePrompt,
	onOpenDiff,
	onRestoreQueuedPrompts,
	onOpenFile,
	onOpenPage,
	onOpenLink,
	getOpenFilePaths,
	onOpenHistory,
	onOpenSideChat,
	onNewChat,
	onModeChange,
	onSessionCreated,
	onSwitchAgent,
	onOpenAgentChat,
	onOpenForkedChat,
	onRewound,
	pendingPrompts,
	launching = false,
	recoveryDelayMs = 1_000,
	recoveryTimeoutMs = REPLACEMENT_TIMEOUT_MS,
	launchPrompt,
	sessionId,
	terminalId,
	workspaceId,
	modelId,
	effortId,
	modeId,
	isSideChat = false,
}: {
	workspaceId: string;
	terminalId: string;
	draftId?: string;
	/** `sessionId` is absent until the agent has run a turn to report one. */
	agent: { id: string; sessionId?: string } | undefined;
	/** The chat is moving here and the host may not have it yet: wait, do not recover. */
	awaitingMove?: boolean;
	onMoveArrived?: () => void;
	isActive: boolean;
	sessionId: string | null;
	pendingPrompts: UserContent[][];
	/** A cloud create launched this pane's chat, which the box may not have made yet. */
	launching?: boolean;
	recoveryDelayMs?: number;
	recoveryTimeoutMs?: number;
	/** A cloud launch's first prompt, which the agent got before this pane. */
	launchPrompt?: string;
	onPendingPromptsSent: () => void;
	onLaunchPromptDelivered?: () => void;
	onLaunchMoved?: (sessionId: string) => void;
	onLaunchedInTerminal?: () => void;
	onQueuePrompt: (content: UserContent[]) => void;
	onRestoreQueuedPrompts: (prompts: UserContent[][]) => void;
	onSessionCreated: (sessionId: string, pendingPrompt?: UserContent[]) => void;
	onModeChange?: (modeId: string) => void;
	onSessionInfo: (info: SessionInfo) => void;
	onOpenFile?: OpenFile;
	onOpenDiff?: OpenDiff;
	onOpenPage?: OpenPage;
	onOpenLink?: OpenLink;
	getOpenFilePaths?: () => ReadonlySet<string>;
	/** Opens the pane header's chat history picker, as `/resume` does. */
	onOpenHistory?: () => void;
	onOpenSideChat?: (question: string) => Promise<boolean>;
	/** Opens a fresh chat with this pane's agent, titled with its label. */
	onNewChat?: (label: string | undefined) => void;
	onSwitchAgent?: (target: AgentSwitchTarget) => void;
	onOpenAgentChat?: (target: AgentSwitchTarget) => void;
	onOpenForkedChat?: (fork: { sessionId: string; terminalId: string }) => void;
	onRewound?: (prompt: string) => void;
	modelId?: string;
	effortId?: string;
	modeId?: string;
	/** A copy of a main chat: it resumes, but never starts over in this pane. */
	isSideChat?: boolean;
}) {
	const { t } = useLingui();
	const snapshotWorktree = useChatTurnSnapshotsEnabled();
	const { client, wiring } = useSessionClient(sessionId);
	const forkChatSession = useForkChatSession(workspaceId);
	const hostReady = useSandboxHostReady(workspaceId);
	const { stored: storedChat, loadOlder: loadOlderStored } =
		useStoredChatSnapshot(sessionId);
	const storedSnapshot =
		storedChat === undefined ? undefined : (storedChat?.snapshot ?? null);
	const { forkToWorktree, canForkToWorktree } = useForkChat(workspaceId);
	const { hostUrl } = useWorkspaceClient();
	const { activeHostUrl: localHostUrl } = useLocalHostService();
	const hostInfo = useHostServiceInfo(hostUrl);
	const { data: agentConfigs } = useAgentConfigs(hostUrl);
	const modelCatalogs = useAgentModelCatalog(
		hostUrl,
		(agentConfigs ?? []).filter((config) =>
			acpHarnessForPreset(config.presetId),
		),
		"chat",
		workspaceId,
		undefined,
		sessionId && agent ? { id: sessionId, presetId: agent.id } : undefined,
	);
	const agentLabel = agentConfigs?.find(
		(config) => config.id === agent?.id,
	)?.label;
	const harness = acpHarnessForPreset(agent?.id);
	const [failure, setFailure] = useState<string | null>(null);
	const [startFailed, setStartFailed] = useState<{
		sessionId: string;
		failure: StartFailure;
	} | null>(null);
	const [switchingAccount, setSwitchingAccount] = useState(false);
	const [transferredFrom, setTransferredFrom] = useState<string | null>(null);
	const {
		replacement,
		hold: holdReplacement,
		release: releaseReplacement,
	} = useReplacementSession((orphan) => {
		void wiring.transport
			.closeSession({ sessionId: orphan })
			.catch(() => undefined);
	});

	const [launchExpired, setLaunchExpired] = useState(false);
	const { stored, checking, checkedAt } = useChatSessionLiveness({
		hostUrl,
		sessionId,
		transport: wiring.transport,
		launching: launching && !launchExpired,
	});
	const queryClient = useQueryClient();
	const checkSession = useCallback(() => {
		void queryClient.invalidateQueries({
			queryKey: ["acp-chat-session", sessionId],
		});
	}, [queryClient, sessionId]);
	const sessionGone = useSessionGoneHandoff({
		sessionId,
		checking,
		checkedAt,
		recheck: checkSession,
		onQueuePrompt,
	});
	useWorkspaceEvent(
		"chat:sessions-changed",
		workspaceId,
		() => {
			void queryClient.invalidateQueries({
				queryKey: ["acp-chat-session", sessionId],
			});
			void queryClient.invalidateQueries({
				queryKey: ["acp-chat-replacement"],
			});
		},
		sessionId !== null,
	);

	const createKey = `${terminalId}:${agent?.id ?? ""}`;
	useEffect(() => watchChatCreate(createKey), [createKey]);
	const attaching = useRef(false);
	const recoveryInFlight = useRef(false);
	const continueAfterRestart = useRef<UserContent[] | null>(null);
	const recoveries = useRef(0);
	// A switch to another agent remounts this pane; its pending calls must not
	// write the old agent back over the new one.
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const start = useCallback(
		async (
			resumeHarness: string,
			resume?: string,
			replacing = false,
		): Promise<boolean> => {
			if (isSideChat && !resume) {
				recoveryInFlight.current = false;
				recoveries.current = MAX_RECOVERIES;
				setFailure(
					t({
						message:
							"This side chat can't continue. Open a new one from the main chat.",
					}),
				);
				return false;
			}
			attaching.current = true;
			setFailure(null);
			try {
				const savedModeId =
					resume || !agent ? undefined : readSavedChatMode(agent.id);
				const startModeId = resume
					? modeId
					: freshStartMode(modeId, savedModeId);
				const fresh = !resume && agent;
				const startModelId =
					modelId ??
					(fresh ? readPresetChoice(MODEL_STORAGE_KEY, agent.id) : null);
				const startEffortId =
					effortId ??
					(fresh ? readPresetChoice(EFFORT_STORAGE_KEY, agent.id) : null);
				const commandId = crypto.randomUUID();
				const createdId = await sharedChatCreate(
					createKey,
					() =>
						createWhenReachable({
							attempt: () =>
								wiring.transport
									.createSession({
										commandId,
										workspaceId,
										harness: resumeHarness,
										terminalId,
										...(startModelId ? { modelId: startModelId } : {}),
										...(startEffortId ? { effortId: startEffortId } : {}),
										...(startModeId ? { modeId: startModeId } : {}),
										...(resume ? {} : { rememberSelections: true }),
										...(resume
											? {
													resume: {
														harnessSessionId: resume,
														...(replacing && sessionId
															? { replacesSessionId: sessionId }
															: {}),
													},
												}
											: {}),
									})
									.then((created) => created.sessionId),
							isReachableFailure: (error) =>
								error instanceof TRPCClientError && error.data != null,
							shouldContinue: () =>
								!replacing && isChatCreateWatched(createKey),
						}),
					(orphan) => {
						void wiring.transport
							.closeSession({ sessionId: orphan })
							.catch(() => undefined);
					},
				);
				if (
					agent &&
					savedModeId &&
					startModeId === savedModeId &&
					hostRemembersChatSelections(hostInfo.data?.version)
				) {
					forgetSavedChatMode(agent.id);
				}
				if (!mounted.current) return false;
				if (replacing) holdReplacement(createdId);
				else onSessionCreated(createdId);
				return true;
			} catch (error) {
				attaching.current = false;
				if (replacing) recoveryInFlight.current = false;
				setFailure(error instanceof Error ? error.message : String(error));
				return false;
			}
		},
		[
			createKey,
			wiring.transport,
			workspaceId,
			terminalId,
			onSessionCreated,
			holdReplacement,
			modelId,
			effortId,
			modeId,
			agent,
			sessionId,
			hostInfo.data?.version,
			isSideChat,
			t,
		],
	);

	// A pane adopted in the background never saw the stream report the agent
	// session, so recovery takes it from the host's row instead.
	const agentSessionId =
		agent?.sessionId ?? stored?.session?.harnessSessionId ?? undefined;
	// Resuming when there is a session to resume, and a plain new one when the
	// pane was opened straight onto the chat and no agent has run yet.
	useEffect(() => {
		if (sessionId || attaching.current || !harness) return;
		void start(harness, agentSessionId);
	}, [sessionId, harness, agentSessionId, start]);

	// The agent copies the session whole — `session/fork` takes no truncation
	// point — so where it was clicked from makes no difference to the branch.
	const forkHere = useCallback(() => {
		if (!sessionId) return;
		void forkChatSession(sessionId).then((forked) => {
			if (!forked) return;
			if (!mounted.current || !onOpenForkedChat) {
				void wiring.transport
					.closeSession({ sessionId: forked.sessionId })
					.catch(() => undefined);
				return;
			}
			onOpenForkedChat(forked);
		});
	}, [forkChatSession, wiring.transport, sessionId, onOpenForkedChat]);

	// A worktree of its own cannot resume this session — the agent keys its
	// sessions to a project directory — so that branch is a fresh chat handed
	// the conversation. Both live under one control because the user is
	// choosing where the work continues, not which mechanism carries it.
	const fork = useCallback(
		(target: ChatForkTarget, transcript: string) => {
			if (target === "workspace") {
				forkHere();
				return;
			}
			if (!agent) return;
			void forkToWorktree({
				agentId: agent.id,
				agentLabel: agentLabel ?? agent.id,
				transcript,
			});
		},
		[forkHere, forkToWorktree, agent, agentLabel],
	);

	const presetLabel =
		agentLabel ??
		agentConfigs?.find((config) => config.presetId === agent?.id)?.label;
	const newChat = useMemo(
		() => (onNewChat ? () => onNewChat(presetLabel) : undefined),
		[onNewChat, presetLabel],
	);

	const startFresh = useCallback(() => {
		if (!harness) return;
		if (isSideChat) {
			newChat?.();
			return;
		}
		continueAfterRestart.current = null;
		attaching.current = false;
		void start(harness);
	}, [harness, start, isSideChat, newChat]);

	const startNewChat = useCallback(async () => {
		if (!harness) return false;
		if (isSideChat) {
			newChat?.();
			return newChat !== undefined;
		}
		const previous = sessionId;
		attaching.current = false;
		const started = await start(harness);
		if (started && previous) {
			void wiring.transport
				.closeSession({ sessionId: previous })
				.catch((error: unknown) =>
					console.warn("[acp-chat] could not close the earlier chat", error),
				);
		}
		return started;
	}, [harness, sessionId, start, wiring.transport, isSideChat, newChat]);

	const configuredChatPresetIds = useMemo(
		() =>
			[
				...new Set((agentConfigs ?? []).map((config) => config.presetId)),
			].filter((presetId) => acpHarnessForPreset(presetId)),
		[agentConfigs],
	);
	const presetIds = useHostChatPresets(configuredChatPresetIds);
	const agentSwitch = useMemo(() => {
		if (!agent || !onSwitchAgent) return undefined;
		if (!presetIds.includes(agent.id)) return undefined;
		return {
			currentPresetId: agent.id,
			agents: presetIds.map((presetId) => {
				const config = agentConfigs?.find(
					(entry) => entry.presetId === presetId,
				);
				const catalog = modelCatalogs[config?.id ?? ""];
				return {
					presetId,
					runtimeModels: true,
					loading: catalog?.loading,
					onLoad: catalog?.load,
					catalogKey: catalog?.key,
					label: config?.label ?? presetId,
					models:
						catalog?.models ?? getAgentModelSupport(presetId)?.models ?? [],
				};
			}),
			onSwitch: async (
				presetId: string,
				nextModel: { id: string; label: string } | null,
				transcript: string,
				currentModeId: string | undefined,
			) => {
				const label =
					agentConfigs?.find((config) => config.presetId === presetId)?.label ??
					presetId;
				const currentLabel =
					agentConfigs?.find((config) => config.presetId === agent.id)?.label ??
					agent.id;
				const target: AgentSwitchTarget = {
					presetId,
					label,
					model: nextModel,
					// Never more access than the chat being left.
					modeId: isUnrestrictedMode(currentModeId)
						? undefined
						: AGENT_DEFAULT_MODE,
					handoffPrompt: transcript.trim()
						? buildChatSessionHandoffPrompt({
								transcript,
								sourceAgentLabel: currentLabel,
							})
						: null,
				};
				const { handoffPrompt } = target;
				if (handoffPrompt && onOpenAgentChat) {
					alert({
						title: t({ message: `Open a new ${label} chat?` }),
						description: t({
							message: `A chat can't switch to another provider partway through. Start a fresh ${label} chat, or fork this conversation into one. This ${currentLabel} chat stays open.`,
						}),
						actions: [
							{
								label: t({ message: "Fork conversation" }),
								variant: "default",
								onClick: () => onOpenAgentChat(target),
							},
							{
								label: t({ message: "Start fresh" }),
								variant: "outline",
								onClick: () =>
									onOpenAgentChat({ ...target, handoffPrompt: null }),
							},
							{ label: t({ message: "Cancel" }), variant: "ghost" },
						],
					});
					return;
				}
				if (sessionId) {
					try {
						await wiring.transport.closeSession({ sessionId });
					} catch (error) {
						console.warn("[acp-chat] could not stop the chat session", error);
						toast.error(t({ message: "Couldn't stop the chat" }));
						return;
					}
				}
				if (!mounted.current) return;
				onSwitchAgent(target);
			},
		};
	}, [
		presetIds,
		agent,
		agentConfigs,
		modelCatalogs,
		onSwitchAgent,
		onOpenAgentChat,
		sessionId,
		t,
		wiring.transport,
	]);

	const sessionDead = stored?.session?.status === "dead";
	const sessionStopped =
		stored !== undefined && stored !== null && !stored.live;
	// A stopped or dead chat has not lost anything: the agent session it was
	// bound to can be loaded again. Dead means the agent exited or failed to
	// start, and a later attempt may get past either. Reopening a pane should
	// just work, so do it.
	const bindings = useTerminalAgentBindings(workspaceId);
	const binding = bindings.get(terminalId);
	const sessionAccount =
		binding?.chatSessionId === sessionId ? binding.account : undefined;
	const terminalSessions = useWorkspaceTerminalSessions(workspaceId, {
		enabled: launching,
	});
	const launch = useCloudLaunchHold({
		launching,
		stored,
		sessionId,
		binding,
		terminalListed: !!terminalSessions.data?.sessions.some(
			(session) => session.terminalId === terminalId,
		),
		recheck: checkSession,
		onLaunchMoved,
		onLaunchedInTerminal,
	});
	useEffect(() => setLaunchExpired(launch.expired), [launch.expired]);
	const continuedInTerminal =
		agentSessionId !== undefined &&
		[...bindings.values()].some(
			(binding) =>
				binding.agentSessionId === agentSessionId &&
				!binding.chatSessionId &&
				binding.endedAt === undefined,
		);
	const closedElsewhere =
		stored?.session?.closedByUser === true &&
		!!sessionId &&
		!isChatSessionReopened(sessionId);
	// This host may still hold an older copy of the chat, so only the move
	// reaching `ready` means it arrived.
	const waitingForMove = awaitingMove === true;
	const moveArrived = useCallback(() => {
		checkSession();
		onMoveArrived?.();
	}, [checkSession, onMoveArrived]);
	const recoverable = Boolean(
		(sessionStopped || sessionDead) &&
			harness &&
			!continuedInTerminal &&
			!closedElsewhere &&
			!waitingForMove &&
			!launch.awaiting,
	);
	if (
		stored?.live &&
		!sessionDead &&
		stored.session?.status !== "starting" &&
		!recoveryInFlight.current
	) {
		recoveries.current = 0;
	}
	// A chat whose agent never ran has nothing to resume, so the next session
	// is sent what the user asked this one. Once: the prompts then wait in the pane.
	const carriedFrom = useRef(new Set<string>());
	const waiting = useRef(pendingPrompts);
	waiting.current = pendingPrompts;
	const carryUnsentPrompts = useCallback(
		async (from: string, prompts?: UserContent[][]) => {
			if (agentSessionId || carriedFrom.current.has(from)) return;
			carriedFrom.current.add(from);
			const unsent =
				prompts ??
				(await loadUnsentPrompts(wiring.transport, from).catch(() => []));
			// A pane opened again carries them again; the earlier copies still wait.
			const queued = new Set(waiting.current.map((p) => JSON.stringify(p)));
			const fresh = unsent.filter((p) => !queued.has(JSON.stringify(p)));
			if (fresh.length > 0 && mounted.current) onRestoreQueuedPrompts(fresh);
		},
		[agentSessionId, wiring.transport, onRestoreQueuedPrompts],
	);
	const recover = useCallback(() => {
		if (!harness || !sessionId || recoveryInFlight.current) return;
		recoveryInFlight.current = true;
		recoveries.current += 1;
		const stopped =
			sessionStopped && continueAfterRestart.current !== null
				? Promise.resolve()
				: wiring.transport.closeSession({ sessionId }).catch(() => undefined);
		void stopped
			.then(() => carryUnsentPrompts(sessionId))
			.then(() => start(harness, agentSessionId, true));
	}, [
		harness,
		agentSessionId,
		sessionId,
		sessionStopped,
		start,
		wiring.transport,
		carryUnsentPrompts,
	]);
	const startAgain = useCallback(
		async (prompts: UserContent[][]) => {
			if (!harness || !sessionId) return;
			const previous = sessionId;
			await carryUnsentPrompts(previous, prompts);
			setStartFailed(null);
			attaching.current = false;
			const started = await start(harness);
			if (started) {
				void wiring.transport
					.closeSession({ sessionId: previous })
					.catch(() => undefined);
			}
		},
		[harness, sessionId, carryUnsentPrompts, start, wiring.transport],
	);
	const switchAccount = useCallback(
		async (
			setAccount: () => Promise<unknown>,
			options?: { stoppedByLimit?: boolean },
		) => {
			if (!harness || !sessionId || recoveryInFlight.current) return;
			recoveryInFlight.current = true;
			setSwitchingAccount(true);
			let accountChanged = false;
			try {
				const queued = await closeChatForAccountSwitch({
					transport: wiring.transport,
					sessionId,
					stoppedByLimit: options?.stoppedByLimit === true,
					hasPanePrompts: () => waiting.current.length > 0,
					setAccount: async () => {
						await setAccount();
						accountChanged = true;
					},
				});
				if (!mounted.current) return;
				setTransferredFrom(sessionId);
				onRestoreQueuedPrompts(queued);
				const restarted = await start(harness, agentSessionId, true);
				if (!restarted && mounted.current) setTransferredFrom(null);
			} catch (error) {
				recoveryInFlight.current = false;
				console.error("[acp-chat] account switch failed", error);
				toast.error(
					accountChanged
						? t({ message: "Couldn't stop the chat" })
						: t({ message: "Couldn't switch the account" }),
				);
			} finally {
				if (mounted.current) setSwitchingAccount(false);
			}
		},
		[
			harness,
			sessionId,
			wiring.transport,
			onRestoreQueuedPrompts,
			start,
			agentSessionId,
			t,
		],
	);
	useEffect(() => {
		if (continuedInTerminal) continueAfterRestart.current = null;
	}, [continuedInTerminal]);
	const restartAndContinue = useCallback(
		async (prompt: UserContent[]) => {
			if (!sessionId) return false;
			if (continueAfterRestart.current !== null) return true;
			continueAfterRestart.current = prompt;
			try {
				await wiring.transport.closeSession({ sessionId });
				checkSession();
				return true;
			} catch (error) {
				continueAfterRestart.current = null;
				console.warn("[acp-chat] could not restart the agent", error);
				toast.error(t({ message: "Couldn't stop the chat" }));
				return false;
			}
		},
		[sessionId, wiring.transport, t, checkSession],
	);
	const { data: replacementState } = useQuery({
		enabled: replacement !== null,
		gcTime: 0,
		queryKey: ["acp-chat-replacement", replacement],
		queryFn: () =>
			replacement
				? wiring.transport.getSession({ sessionId: replacement })
				: Promise.resolve(null),
		refetchInterval: 500,
		refetchIntervalInBackground: true,
	});
	const warmed = useRef<{ sessionId: string; done: Promise<void> } | null>(
		null,
	);
	useEffect(() => {
		if (!replacement) return;
		const commit = () => {
			recoveryInFlight.current = false;
			if (replacement === sessionId && replacementState?.live) {
				queryClient.setQueriesData(
					{
						queryKey: ["acp-chat-session", sessionId, hostUrl],
						type: "active",
					},
					replacementState,
				);
			}
			const prompt = continueAfterRestart.current ?? undefined;
			continueAfterRestart.current = null;
			if (sessionId) carryReaderPosition(sessionId, replacement);
			onSessionCreated(replacement, prompt);
			releaseReplacement();
		};
		const status = replacementState?.session?.status;
		if (status === "dead") {
			recoveryInFlight.current = false;
			releaseReplacement();
			setFailure(
				replacementState?.lastError ??
					t({ message: "The agent stopped while resuming the conversation." }),
			);
			return;
		}
		if (replacementState?.live && status !== "starting") {
			const reopened = replacementState.session?.harnessSessionId;
			if (
				continueAfterRestart.current &&
				agentSessionId &&
				reopened &&
				reopened !== agentSessionId
			) {
				recoveryInFlight.current = false;
				releaseReplacement();
				setFailure(
					t({ message: "The agent stopped while resuming the conversation." }),
				);
				void wiring.transport
					.closeSession({ sessionId: replacement })
					.catch(() => undefined);
				return;
			}
			if (warmed.current?.sessionId !== replacement) {
				warmed.current = {
					sessionId: replacement,
					done: warmTranscript(replacement, wiring).catch(() => undefined),
				};
			}
			let current = true;
			void warmed.current.done.then(() => {
				if (current) commit();
			});
			return () => {
				current = false;
			};
		}
	}, [
		replacement,
		replacementState,
		agentSessionId,
		queryClient,
		hostUrl,
		sessionId,
		wiring,
		onSessionCreated,
		releaseReplacement,
		t,
	]);
	const awaitingReplacement = !replacementState?.live;
	useEffect(() => {
		if (!replacement || !awaitingReplacement) return;
		const timer = setTimeout(() => {
			recoveryInFlight.current = false;
			releaseReplacement();
			setFailure(t({ message: "The connection timed out" }));
			void wiring.transport
				.closeSession({ sessionId: replacement })
				.catch(() => undefined)
				.then(checkSession);
		}, recoveryTimeoutMs);
		return () => clearTimeout(timer);
	}, [
		replacement,
		awaitingReplacement,
		recoveryTimeoutMs,
		releaseReplacement,
		checkSession,
		wiring.transport,
		t,
	]);
	const recovering =
		switchingAccount ||
		replacement !== null ||
		(recoverable &&
			(recoveryInFlight.current || recoveries.current < MAX_RECOVERIES));
	useEffect(() => {
		if (!recovering || replacement !== null || recoveryInFlight.current) return;
		const delayMs =
			recoveries.current === 0 && failure === null
				? 0
				: recoveryDelayMs * 2 ** Math.max(recoveries.current - 1, 0);
		const timer = setTimeout(recover, delayMs);
		return () => clearTimeout(timer);
	}, [recovering, recover, failure, recoveryDelayMs, replacement]);
	const retryRecovery = useCallback(() => {
		recoveries.current = 0;
		setFailure(null);
		recover();
	}, [recover]);

	const onStartFailed = useCallback(
		(failure: StartFailure | null) => {
			if (!sessionId || !mounted.current) return;
			setStartFailed((current) =>
				failure
					? { sessionId, failure }
					: current?.sessionId === sessionId
						? null
						: current,
			);
		},
		[sessionId],
	);

	const liveStartFailure =
		startFailed?.sessionId === sessionId ? startFailed.failure : null;
	const chatFailure = chatStartFailure({
		canChat: Boolean(harness),
		sessionId,
		hasClient: Boolean(client),
		recovering,
		liveStartFailure,
		sessionDead,
		sessionStopped,
		createFailure: failure,
		storedError: stored?.lastError,
		stored,
	});
	const covered =
		launching && (!stored?.session || (!!launchPrompt && chatFailure === null));
	useEffect(() => {
		if (launching && !covered) onLaunchPromptDelivered?.();
	}, [launching, covered, onLaunchPromptDelivered]);
	// A chat the user carried on in a terminal is not waiting for an install.
	const installFailure =
		chatFailure?.path === "stopped" && continuedInTerminal ? null : chatFailure;
	const installable = isCodingAgentId(agent?.id) ? agent.id : null;
	const onThisMachine = Boolean(localHostUrl) && hostUrl === localHostUrl;
	const agentStatus = electronTrpc.codingAgents.status.useQuery(
		{ agent: installable ?? "claude" },
		{
			enabled: installFailure !== null && installable !== null && onThisMachine,
		},
	);
	const missingNow = missingCodingAgent({
		agentId: agent?.id,
		failed: installFailure !== null,
		usable: agentStatus.data?.usable,
		hostUrl,
		localHostUrl,
	});
	// The card stays once shown, so an install from Settings turns it into Try again.
	const failureKey = sessionId ?? terminalId;
	const [missingIn, setMissingIn] = useState<string | null>(null);
	useEffect(() => {
		if (missingNow) setMissingIn(failureKey);
	}, [missingNow, failureKey]);
	const missingAgent =
		installFailure && (missingNow || missingIn === failureKey)
			? (missingNow ?? installable)
			: null;
	const installRunning = useAgentInstallRunning(installable ?? "claude", {
		enabled: missingAgent !== null,
	});
	const lookingUpAgent =
		installFailure !== null &&
		installable !== null &&
		onThisMachine &&
		agentStatus.isPending;
	const { data: stoppedPrompts } = useQuery({
		enabled:
			missingAgent !== null &&
			installFailure?.path === "stopped" &&
			sessionId !== null &&
			!agentSessionId,
		queryKey: ["acp-chat-unsent-prompts", sessionId],
		queryFn: () => loadUnsentPrompts(wiring.transport, sessionId as string),
	});

	const draftKey = chatDraftKey(draftId ?? terminalId);

	const editMessage = useCallback(
		async (request: ChatEditRequest) => {
			if (!sessionId || !onRewound) return;
			const handoffPrompt = request.transcript.trim()
				? buildChatRewindPrompt({
						transcript: request.transcript,
						...(agentLabel ? { sourceAgentLabel: agentLabel } : {}),
					})
				: null;
			let rewound: { sessionId: string } | null;
			try {
				rewound = await wiring.transport.rewindSession({
					commandId: crypto.randomUUID(),
					sessionId,
					itemId: request.itemId,
					workspaceId,
					prompt: request.messageText,
					...(handoffPrompt ? { handoffPrompt } : {}),
					...(modelId ? { modelId } : {}),
					...(effortId ? { effortId } : {}),
					...(modeId ? { modeId } : {}),
					...(snapshotWorktree ? { snapshotWorktree: true } : {}),
				});
			} catch (error) {
				// A host from before rewindSession: fall back to a fresh session
				// that is handed the conversation in plain view.
				if (
					!(
						error instanceof TRPCClientError &&
						/No procedure/.test(error.message)
					)
				) {
					console.error("[acp-chat] edit failed", error);
					toast.error(t({ message: "Couldn't edit the message" }), {
						description: errorMessage(error, t({ message: "Unknown error" })),
					});
					return;
				}
				rewound = null;
			}
			if (!mounted.current) return;
			if (request.filesLeftChanged > 0)
				toast(
					t({
						message: "Only the chat was rewound. Your files were not changed.",
					}),
				);
			if (rewound) {
				onSessionCreated(rewound.sessionId);
			} else {
				attaching.current = false;
				onRewound(
					handoffPrompt
						? `${handoffPrompt}\n\n${request.messageText}`
						: request.messageText,
				);
			}
			void wiring.transport
				.closeSession({ sessionId })
				.catch((error: unknown) =>
					console.warn("[acp-chat] could not close the edited chat", error),
				);
		},
		[
			sessionId,
			onRewound,
			onSessionCreated,
			wiring.transport,
			workspaceId,
			t,
			agentLabel,
			modelId,
			effortId,
			modeId,
			snapshotWorktree,
		],
	);
	const onEditMessage = useCallback(
		(request: ChatEditRequest) => void editMessage(request),
		[editMessage],
	);

	const launched = useMemo(
		() =>
			launchPrompt
				? [{ type: "text" as const, text: launchPrompt }]
				: undefined,
		[launchPrompt],
	);
	const draft = () => (
		<DraftChat
			draftKey={draftKey}
			getOpenFilePaths={getOpenFilePaths}
			isActive={isActive}
			launched={launched}
			onOpenHistory={onOpenHistory}
			onQueue={onQueuePrompt}
			queued={pendingPrompts}
			workspaceId={workspaceId}
		/>
	);

	if (waitingForMove && sessionId) {
		return (
			<MoveProgress
				chatSessionId={sessionId}
				workspaceId={workspaceId}
				sessionLive={stored?.live === true}
				onCheckSession={checkSession}
				onArrived={moveArrived}
			/>
		);
	}

	if (installFailure && (missingAgent || lookingUpAgent)) {
		const carried =
			installFailure.path === "live"
				? installFailure.failure.prompts
				: installFailure.path === "stopped"
					? (stoppedPrompts ?? [])
					: [];
		const queued = new Set(pendingPrompts.map((p) => JSON.stringify(p)));
		const shownPrompts = [
			...carried.filter((p) => !queued.has(JSON.stringify(p))),
			...pendingPrompts,
		];
		const retry =
			installFailure.path === "live"
				? () => void startAgain(installFailure.failure.prompts)
				: installFailure.path === "stopped"
					? retryRecovery
					: startFresh;
		return (
			<DraftChat
				draftKey={draftKey}
				getOpenFilePaths={getOpenFilePaths}
				isActive={isActive}
				onOpenHistory={onOpenHistory}
				onQueue={onQueuePrompt}
				queued={pendingPrompts}
				transcript={
					<div className="flex min-h-0 flex-1 flex-col">
						<PendingPromptsView prompts={shownPrompts} />
						{missingAgent && (
							<AgentMissingCard
								agent={missingAgent}
								detail={installFailure.detail}
								installed={agentStatus.data?.usable === true}
								installRunning={installRunning}
								outdated={
									agentStatus.data?.installed && agentStatus.data.version
										? {
												version: agentStatus.data.version,
												minVersion: agentStatus.data.minVersion,
												ownInstall: agentStatus.data.source === "path",
											}
										: undefined
								}
								otherAgents={(agentSwitch?.agents ?? []).filter(
									(other) => other.presetId !== agent?.id,
								)}
								onUseAgent={(presetId) =>
									onSwitchAgent?.({
										presetId,
										label:
											agentSwitch?.agents.find(
												(other) => other.presetId === presetId,
											)?.label ?? presetId,
										model: null,
										modeId: undefined,
										handoffPrompt: null,
									})
								}
								onRetry={retry}
							/>
						)}
					</div>
				}
				workspaceId={workspaceId}
			/>
		);
	}

	if (launch.expired && harness) {
		return <AcpRecovery onStartNew={startFresh} reason="no-transcript" />;
	}

	// Covers the session until it reports the launch's first turn; kept at one
	// position in both returns below so neither view remounts on the swap.
	const launchCover = covered && (
		<div className="absolute inset-0 flex bg-background">
			<DraftChat
				draftKey={draftKey}
				getOpenFilePaths={getOpenFilePaths}
				isActive={isActive}
				launched={launched}
				onOpenHistory={onOpenHistory}
				onQueue={onQueuePrompt}
				queued={pendingPrompts}
				status={<CloudLaunchStatus workspaceId={workspaceId} />}
				workspaceId={workspaceId}
			/>
		</div>
	);
	if (launching && !stored?.session) {
		return (
			<>
				{null}
				{launchCover}
			</>
		);
	}

	const lost = failure !== null && stored === null;
	if (
		harness &&
		sessionId &&
		(sessionDead || sessionStopped || lost) &&
		!recovering
	) {
		return (
			<AcpRecovery
				detail={failure ?? stored?.lastError ?? undefined}
				onStartNew={startFresh}
				{...(continuedInTerminal ? {} : { onResume: retryRecovery })}
				reason={continuedInTerminal ? "in-terminal" : "stopped"}
			/>
		);
	}

	if (!client || !sessionId) {
		if (failure && harness) {
			return (
				<AcpRecovery
					detail={failure}
					onStartNew={startFresh}
					reason="no-transcript"
				/>
			);
		}
		if (!harness) {
			return (
				<div className="flex h-full w-full items-center justify-center p-4 text-center text-muted-foreground text-xs">
					<Trans>This agent can't be opened as a chat.</Trans>
				</div>
			);
		}
		if (storedSnapshot === undefined) return null;
		if (storedChat && sessionId) {
			return (
				<DraftChat
					draftKey={draftKey}
					getOpenFilePaths={getOpenFilePaths}
					isActive={isActive}
					onOpenHistory={onOpenHistory}
					onQueue={onQueuePrompt}
					queued={pendingPrompts}
					transcript={
						<StoredChatTranscript
							chatId={sessionId}
							onLoadOlder={loadOlderStored}
							pending={pendingPrompts}
							stored={storedChat}
						/>
					}
					workspaceId={workspaceId}
				/>
			);
		}
		return draft();
	}

	return (
		<>
			<SessionView
				chatKey={terminalId}
				hostReady={hostReady}
				presetId={agent?.id}
				client={client}
				draftKey={draftKey}
				{...(recovering ||
				checking ||
				covered ||
				sessionGone.holding ||
				transferredFrom === sessionId
					? {
							held: {
								queued: pendingPrompts,
								onQueue: onQueuePrompt,
								...(launched ? { launched } : {}),
							},
						}
					: {})}
				key={sessionId}
				storedSnapshot={storedSnapshot ?? null}
				onPendingPromptsSent={onPendingPromptsSent}
				onLaunchPromptDelivered={
					launching || launchPrompt ? onLaunchPromptDelivered : undefined
				}
				agentLabel={agentLabel}
				agentSwitch={agentSwitch}
				onModeChange={onModeChange}
				canForkToWorktree={canForkToWorktree}
				isActive={isActive && !covered}
				onFork={fork}
				onEditMessage={onRewound ? onEditMessage : undefined}
				onRestartAndContinue={harness ? restartAndContinue : undefined}
				onSessionGone={sessionGone.onSessionGone}
				onStartNewChat={harness ? startNewChat : undefined}
				onUserPrompt={agent ? () => saveLastChatAgent(agent.id) : undefined}
				onSwitchAccount={switchAccount}
				sessionAccount={sessionAccount}
				openDiff={onOpenDiff}
				openFile={onOpenFile}
				openPage={onOpenPage}
				openLink={onOpenLink}
				getOpenFilePaths={getOpenFilePaths}
				onOpenHistory={onOpenHistory}
				onOpenSideChat={onOpenSideChat}
				onNewChat={newChat}
				onSessionState={(state) => {
					if (!mounted.current) return;
					onSessionInfo(
						sessionInfoFromState(covered ? null : state, agent?.sessionId),
					);
				}}
				onStartFailed={onStartFailed}
				pendingPrompts={pendingPrompts}
				terminalId={terminalId}
				workspaceId={workspaceId}
			/>
			{launchCover}
		</>
	);
}
