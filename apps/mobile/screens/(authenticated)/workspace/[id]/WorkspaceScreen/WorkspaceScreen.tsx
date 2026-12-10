import type { MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { prompt } from "@superset/alert-prompt";
import {
	acpHarnessForPreset,
	emptySnapshot,
	type SessionSnapshot,
} from "@superset/chat/core";
import type {
	ComposerHandle,
	ComposerQuickKeysAction,
} from "@superset/composer";
import { i18n } from "@superset/i18n";
import { rawErrorMessage } from "@superset/i18n/errors";
import { BRAND } from "@superset/shared/brand";
import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import { hostReadsAttachmentParts } from "@superset/shared/host-version";
import { pressableTitle, TitlePress } from "@superset/title-press";
import { useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import {
	Stack,
	useFocusEffect,
	useLocalSearchParams,
	useRouter,
} from "expo-router";
import {
	CloudOff,
	Plus,
	SquareTerminal,
	TriangleAlert,
} from "lucide-react-native";
import {
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import type { ViewInstance } from "react-native";
import {
	ActivityIndicator,
	Alert,
	Dimensions,
	Keyboard,
	type KeyboardEvent,
	LayoutAnimation,
	Pressable,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PromptInputAttachmentItem } from "@/components/ai-elements/prompt-input";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useArchivedCloudWorkspaces } from "@/hooks/useArchivedCloudWorkspaces";
import { usePendingCloudCreatesStore } from "@/hooks/useCloudWorkspaces";
import { getHostWorkspacesQueryPrefix } from "@/hooks/useHostWorkspaces";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { agentIconSource } from "@/lib/agent-icons";
import { chatAttachmentParts } from "@/lib/attachments/chatParts";
import {
	awaitAttachmentUploads,
	setDraftAttachmentHome,
	toAttachmentFiles,
} from "@/lib/attachments/upload";
import { getChatTransport } from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { contentScrollsUnderHeader, HeaderToolbar } from "@/lib/navigation";
import { posthog } from "@/lib/posthog";
import { apiClient } from "@/lib/trpc/client";
import { useVoiceActive } from "@/lib/voice/voiceStore";
import {
	DEFAULT_AGENT_ID,
	useNewSessionPreferencesStore,
} from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useAttentionLabel } from "@/screens/(authenticated)/(home)/home/hooks/useAttentionLabel";
import {
	getHostTerminalsQueryKey,
	useHostTerminals,
} from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { HeaderNotice } from "@/screens/(authenticated)/components/HeaderNotice";
import {
	anchorOf,
	ToolbarAnchor,
} from "@/screens/(authenticated)/components/ToolbarAnchor";
import { useResolveAcpChatEnabled } from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import {
	agentLaunchPresetId,
	resolveAgentLaunchPreferences,
} from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { useCreateCloudWorkspace } from "@/screens/(authenticated)/hooks/useCreateCloudWorkspace";
import { useCreateTerminalWorkspace } from "@/screens/(authenticated)/hooks/useCreateTerminalWorkspace";
import { useHostAgentConfigs } from "@/screens/(authenticated)/hooks/useHostAgentConfigs";
import { useSlashCommands } from "@/screens/(authenticated)/hooks/useSlashCommands";
import {
	useComposerDraftsStore,
	workspaceDraftKey,
} from "@/screens/(authenticated)/stores/composerDraftsStore";
import {
	type SessionTabKind,
	useLastSessionTabStore,
} from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { useLastWorkspaceStore } from "@/screens/(authenticated)/stores/lastWorkspaceStore";
import { usePendingWorkspaceCreatesStore } from "@/screens/(authenticated)/stores/pendingWorkspaceCreatesStore";
import { usePinnedWorkspacesStore } from "@/screens/(authenticated)/stores/pinnedWorkspacesStore";
import { useTerminalSeenStore } from "@/screens/(authenticated)/stores/terminalSeenStore";
import { useTerminalTabOrderStore } from "@/screens/(authenticated)/stores/terminalTabOrderStore";
import { useUnreadWorkspacesStore } from "@/screens/(authenticated)/stores/unreadWorkspacesStore";
import { hostStartsChats } from "@/screens/(authenticated)/utils/hostStartsChats";
import {
	ChatSessionView,
	type ChatSessionViewHandle,
} from "../components/ChatSessionView";
import { CloudWorkspaceProvisioningState } from "../components/CloudWorkspaceProvisioningState";
import { ScrollToBottomButton } from "../components/ScrollToBottomButton";
import {
	TerminalComposer,
	type TerminalQuickKey,
} from "../components/TerminalComposer";
import {
	type TerminalConnectionState,
	type TerminalControlMessage,
	type TerminalSelectState,
	TerminalWebView,
	type TerminalWebViewHandle,
} from "../components/TerminalWebView";
import { useHostCompatibility } from "../hooks/useHostCompatibility";
import { usePullRequestDiffstat } from "../hooks/usePullRequestDiffstat";
import { usePullRequestIconUri } from "../hooks/usePullRequestIconUri";
import { useStoredChatSnapshot } from "../hooks/useStoredChatSnapshot";
import { useWorkspaceHeaderActions } from "../hooks/useWorkspaceHeaderActions";
import { useWorkspacePullRequests } from "../hooks/useWorkspacePullRequest";
import {
	useActiveChatRunning,
	useActiveChatStore,
} from "../stores/activeChatStore";
import {
	NO_PENDING_PROMPTS,
	usePendingPromptsStore,
} from "../stores/pendingPromptsStore";
import { chatStart, forgetChatStart } from "../utils/chatStarts";
import { keyboardOverlap } from "../utils/keyboardOverlap";
import { mostRecentTerminalRow } from "../utils/mostRecentTerminalRow";
import { openDesktopChatTab } from "../utils/openDesktopChatTab";
import { orderTerminalRows } from "../utils/orderTerminalRows";
import { PULL_REQUEST_SYMBOL, pullRequestStatus } from "../utils/pullRequest";
import { resumeChat } from "../utils/resumeChat";
import { sessionsNeedingMe } from "../utils/sessionsNeedingMe";
import { CloudRefusalPlaceholder } from "./components/CloudRefusalPlaceholder";
import { StoredChatView } from "./components/StoredChatView";
import { WorkspaceCreateFailedState } from "./components/WorkspaceCreateFailedState";
import { WorkspaceCreatingState } from "./components/WorkspaceCreatingState";
import { WorkspacePlaceholder } from "./components/WorkspacePlaceholder";
import { useReplacementHold } from "./hooks/useReplacementHold";
import { freshChatStuck } from "./utils/freshChatStuck";
import { landedAfterAll } from "./utils/landedAfterAll";
import { launchTranscript } from "./utils/launchTranscript";
import { opensBlankChat } from "./utils/opensBlankChat";
import {
	dropLaunch,
	LAUNCH_BACKSTOP_MS,
	launchStage,
} from "./utils/pendingLaunch";
import { sendQueued } from "./utils/sendQueued";
import { sessionsListed } from "./utils/sessionsListed";
import { idleShellRestart, shellRestart } from "./utils/shellRestart";
import { shellToRestart } from "./utils/shellToRestart";
import { storedChatShown } from "./utils/storedChatShown";
import { wakeLanded } from "./utils/wakeLanded";
import { wakeStarts } from "./utils/wakeStarts";

const NOTICE_MS = 1500;
const WAKE_SETTLE_MS = 10_000;
const NO_STORED_HISTORY = emptySnapshot();

// No fullScreenGestureEnabled: false here. On iOS 26 the system's back swipe
// IS the full-screen one, and react-native-screens reads that flag as "no back
// gesture at all" rather than "edge only" — the old edge recognizer is gone.
const headerOptions = {
	headerShown: true,
	headerBackButtonDisplayMode: "minimal",
	headerShadowVisible: false,
} as const;

const PENDING_CREATE_POLL_MS = 2_000;
/** Worktree add + base fetch on monorepo-scale repos; failed state past this. */
const PENDING_CREATE_ROW_TIMEOUT_MS = 5 * 60_000;
/** The row landed but the launched agent never produced a session. */
const PENDING_CREATE_SESSION_TIMEOUT_MS = 60_000;

const STATE_BANNERS: Partial<
	Record<TerminalConnectionState, MessageDescriptor>
> = {
	connecting: msg({ message: "Connecting…" }),
	reconnecting: msg({
		message: "Reconnecting…",
	}),
	denied: msg({
		message: "You don't have access to this terminal.",
	}),
};

/**
 * The workspace IS the terminal: one session is open at a time, and it is the
 * one live attached stream. Chrome: the compact header (name → action sheet,
 * sessions menu) and the terminal composer, whose quick-key row also carries
 * this workspace's pull requests.
 */
export function WorkspaceScreen() {
	const { t } = useLingui();
	const appName = BRAND.NAME;
	const params = useLocalSearchParams<{
		id: string;
		tab?: string;
		fresh?: string;
	}>();
	const id = params.id;
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const queryClient = useQueryClient();

	const setLastWorkspaceId = useLastWorkspaceStore(
		(state) => state.setWorkspaceId,
	);
	useFocusEffect(
		useCallback(() => {
			if (id) setLastWorkspaceId(id);
		}, [id, setLastWorkspaceId]),
	);

	const {
		workspace,
		host,
		cloud,
		sandboxUnreachable,
		sandboxWaking,
		sandboxRefusal,
		retrySandbox,
		sandboxRetrying,
		isResolving,
	} = useWorkspaceHost(id ?? null, { refresh: true });
	const { workspaces: archivedRows } = useArchivedCloudWorkspaces({
		enabled: !cloud && !workspace && !isResolving,
	});
	const archivedCloud = cloud
		? null
		: (archivedRows.find((row) => row.id === id) ?? null);
	const {
		terminalsByWorkspace,
		isReady: terminalsReady,
		isError: terminalsFailed,
	} = useHostTerminals(host, id);
	const pullRequests = useWorkspacePullRequests(id ?? null);

	// Tabs hold the arrangement the user dragged in the sessions sheet, falling
	// back to creation order — the hook's activity sort is right for home rows
	// but makes tabs swap places under the user whenever relative activity
	// changes.
	const savedOrder = useTerminalTabOrderStore((state) =>
		id ? state.orderByWorkspace[id] : undefined,
	);
	const rows = useMemo(
		() =>
			orderTerminalRows(
				id ? (terminalsByWorkspace.get(id) ?? []) : [],
				savedOrder,
			),
		[terminalsByWorkspace, id, savedOrder],
	);

	// Active tab: the deep-linked ?tab= until the user switches, then the tab
	// this workspace was left on, else the most recently active session. A deep
	// link names a session on purpose — a notification has to win over what the
	// device remembers. Falls back gracefully when a candidate's terminal has
	// died.
	const [pickedTerminalId, setPickedTerminalId] = useState<string | null>(null);
	const rememberedTerminalId = useLastSessionTabStore((state) =>
		id ? state.tabByWorkspace[id] : undefined,
	);
	const rememberedKind = useLastSessionTabStore((state) =>
		id ? state.kindByWorkspace[id] : undefined,
	);
	const tabsHydrated = useLastSessionTabStore((state) => state.hasHydrated);
	useEffect(() => {
		if (params.tab) setPickedTerminalId(null);
	}, [params.tab]);
	const launch = usePendingCloudCreatesStore(
		(state) => (id && state.byId[id]?.launch) || null,
	);
	const stage = launchStage({
		launch,
		rows,
		cloudStatus: cloud ? cloud.status : isResolving ? undefined : null,
		unreachable: sandboxUnreachable,
		picked: pickedTerminalId ?? params.tab ?? null,
	});
	const launching = stage === "starting" || stage === "unreachable";
	const wakingFromIdle = sandboxWaking && cloud?.status === "asleep";
	const [wakeSettling, setWakeSettling] = useState(false);
	const [restart, dispatchRestart] = useReducer(shellRestart, idleShellRestart);
	if (wakeStarts({ wakingFromIdle, wakeSettling })) {
		setWakeSettling(true);
		dispatchRestart({ type: "wake" });
	}
	useEffect(() => {
		if (!wakeSettling || wakingFromIdle) return;
		const timer = setTimeout(() => setWakeSettling(false), WAKE_SETTLE_MS);
		return () => clearTimeout(timer);
	}, [wakeSettling, wakingFromIdle]);
	const listed = sessionsListed({
		ready: terminalsReady,
		failed: terminalsFailed,
		empty: rows.length === 0,
		settling: wakeSettling,
	});
	const failedCreate = usePendingCloudCreatesStore(
		(state) => (id && state.byId[id]?.failure) || null,
	);
	const blankChat = opensBlankChat({
		hostKnown: host !== null,
		listed,
		empty: rows.length === 0,
		launching,
		failedCreate: failedCreate !== null,
	});
	const [blankStart, setBlankStart] = useState<{
		snapshot: SessionSnapshot;
		session: Promise<string>;
	} | null>(null);
	if (!blankChat && blankStart !== null) setBlankStart(null);
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
	const launchSnapshot = useMemo(
		() => launch && launchTranscript(launch.prompt, launch.startedAt),
		[launch],
	);
	const launchingSession = launching ? (launch?.sessionId ?? null) : null;
	const openingCandidate =
		pickedTerminalId ?? params.tab ?? rememberedTerminalId ?? null;
	const deadShell = shellToRestart({
		afterWake: wakeSettling,
		listed,
		candidate: openingCandidate,
		rememberedTerminalId,
		rememberedKind,
		rows,
		abandoned: restart.abandoned,
	});
	const restartedShell = restart.restarting;
	if (
		restartedShell !== null &&
		rows.some((row) => row.terminalId === restartedShell)
	)
		dispatchRestart({ type: "listed", id: restartedShell });
	const restartingShell =
		deadShell ?? (restartedShell === openingCandidate ? restartedShell : null);
	const activeTerminalId = useMemo(() => {
		if (launchingSession) return launchingSession;
		// Nothing to resolve against until AsyncStorage answers (~165ms cold):
		// picking the first row now attaches a stream to the wrong session and
		// swaps it out from under the user when the remembered tab lands.
		if (!tabsHydrated) return null;
		if (params.fresh && params.fresh === (pickedTerminalId ?? params.tab))
			return params.fresh;
		const candidates = [pickedTerminalId, params.tab, rememberedTerminalId];
		// An unanswered or failed list says nothing about whether it is gone.
		if (!listed || (cloud && !host)) {
			return candidates.find((candidate) => !!candidate) ?? null;
		}
		if (restartingShell) return restartingShell;
		for (const candidate of candidates) {
			if (candidate && rows.some((row) => row.terminalId === candidate)) {
				return candidate;
			}
		}
		return mostRecentTerminalRow(rows)?.terminalId ?? null;
	}, [
		launchingSession,
		tabsHydrated,
		listed,
		cloud,
		host,
		pickedTerminalId,
		params.tab,
		params.fresh,
		rememberedTerminalId,
		restartingShell,
		rows,
	]);

	// --- pending create (enqueued via `workspaces.createEnqueued`) ---
	// The settled event only exists on the desktop's event bus, so poll the
	// creating host until the row and its first session appear.
	const pendingCreate = usePendingWorkspaceCreatesStore((state) =>
		id ? state.pendingById[id] : undefined,
	);
	const clearPendingCreate = usePendingWorkspaceCreatesStore(
		(state) => state.clear,
	);
	const failPendingCreate = usePendingWorkspaceCreatesStore(
		(state) => state.fail,
	);
	const createWorkspace = useCreateTerminalWorkspace();
	const createCloudWorkspace = useCreateCloudWorkspace();
	// Latches while an unproven failure is being checked against the host, so
	// a second tap cannot start the duplicate the check exists to prevent.
	const [retryingCreate, setRetryingCreate] = useState(false);
	// A back-swipe unmounts this screen without clearing the pending entry, so
	// the check needs its own liveness signal before it acts on the answer.
	const screenLive = useRef(true);
	useEffect(() => {
		screenLive.current = true;
		return () => {
			screenLive.current = false;
		};
	}, []);
	const isCreating =
		!!pendingCreate && !pendingCreate.failure && rows.length === 0;
	const workspaceResolved = workspace !== null;
	const createFailed =
		!!pendingCreate?.failure && !workspaceResolved && rows.length === 0;

	// Poll through the failed state too: a relay timeout can reject a create
	// the host actually finished, and the row arriving is what heals it.
	const pollingActive = isCreating || createFailed;
	useEffect(() => {
		if (!pollingActive || !pendingCreate) return;
		const interval = setInterval(() => {
			void queryClient.invalidateQueries({
				queryKey: getHostWorkspacesQueryPrefix(pendingCreate.hostId),
			});
			void queryClient.invalidateQueries({
				queryKey: getHostTerminalsQueryKey(pendingCreate.hostId),
			});
		}, PENDING_CREATE_POLL_MS);
		return () => clearInterval(interval);
	}, [pollingActive, pendingCreate, queryClient]);

	// The launched session arrived — the create is done for this screen.
	useEffect(() => {
		if (pendingCreate && !pendingCreate.failure && rows.length > 0) {
			clearPendingCreate(pendingCreate.workspaceId);
		}
	}, [pendingCreate, rows.length, clearPendingCreate]);

	// The create "failed" but the workspace actually exists (e.g. a legacy
	// synchronous create that timed out at the relay while the host finished
	// anyway) — the real workspace wins over the failed state.
	useEffect(() => {
		if (pendingCreate?.failure && workspaceResolved) {
			clearPendingCreate(pendingCreate.workspaceId);
		}
	}, [pendingCreate, workspaceResolved, clearPendingCreate]);

	// No row within the backstop: the create died host-side and there is no
	// event channel to say so. Resolve to the failed state rather than spin.
	useEffect(() => {
		if (!pendingCreate || pendingCreate.failure || workspaceResolved) return;
		const workspaceId = pendingCreate.workspaceId;
		const remaining = Math.max(
			0,
			pendingCreate.startedAt + PENDING_CREATE_ROW_TIMEOUT_MS - Date.now(),
		);
		const timer = setTimeout(() => {
			// The backstop only means the host has not answered inside the
			// window — it may still be working, so the outcome is unknown.
			failPendingCreate(workspaceId, {
				outcome: "unknown",
				message: t({ message: "The host hasn't answered." }),
			});
		}, remaining);
		return () => clearTimeout(timer);
	}, [pendingCreate, workspaceResolved, failPendingCreate, t]);

	// Row landed but no session followed (agent failed to launch): fall
	// through to the regular empty state instead of spinning.
	useEffect(() => {
		if (!pendingCreate || pendingCreate.failure || !workspaceResolved) return;
		const workspaceId = pendingCreate.workspaceId;
		const timer = setTimeout(
			() => clearPendingCreate(workspaceId),
			PENDING_CREATE_SESSION_TIMEOUT_MS,
		);
		return () => clearTimeout(timer);
	}, [pendingCreate, workspaceResolved, clearPendingCreate]);

	// Retry mints a fresh id and re-enters Creating via replace, so back
	// never returns to the dead failed state (desktop's `replace: true`).
	//
	// A fresh id is also why an unproven failure has to be checked first: if
	// the host finished the create the relay gave up on, retrying would leave
	// the user with two worktrees and no way to tell which is which. Ask the
	// host directly rather than trusting the poll to have landed yet.
	const retryCreate = useCallback(async () => {
		if (!pendingCreate || retryingCreate) return;
		const { workspaceId, hostId, hostUrl, input, failure } = pendingCreate;
		if (failure?.outcome === "unknown") {
			setRetryingCreate(true);
			const rows = await getHostServiceClientByUrl(hostUrl)
				.workspace.list.query()
				.catch(() => null);
			setRetryingCreate(false);
			// The screen moved on while we were asking — the user left, or the
			// poll resolved it. Creating now would land a workspace nobody is
			// waiting on.
			if (
				!screenLive.current ||
				!usePendingWorkspaceCreatesStore.getState().pendingById[workspaceId]
			) {
				return;
			}
			if (rows === null) {
				// The host did not answer either, so the first create is still
				// unproven. Creating on a guess is the one thing this check
				// exists to prevent.
				failPendingCreate(workspaceId, {
					outcome: "unknown",
					message: t({ message: "Still can't reach the host." }),
				});
				return;
			}
			if (rows.some((row) => row.id === workspaceId)) {
				// It landed after all — the poll's invalidation resolves the
				// screen onto the real workspace.
				clearPendingCreate(workspaceId);
				void queryClient.invalidateQueries({
					queryKey: getHostWorkspacesQueryPrefix(hostId),
				});
				return;
			}
		}
		clearPendingCreate(workspaceId);
		createWorkspace.mutate({ ...input, replace: true });
	}, [
		pendingCreate,
		retryingCreate,
		clearPendingCreate,
		failPendingCreate,
		createWorkspace,
		queryClient,
		t,
	]);

	const dismissFailedCreate = useCallback(() => {
		if (pendingCreate) clearPendingCreate(pendingCreate.workspaceId);
		router.back();
	}, [pendingCreate, clearPendingCreate, router]);

	const hostUrl = host
		? hostServiceUrl(host.organizationId, host.machineId)
		: null;
	const hostCompatibility = useHostCompatibility(hostUrl);
	const hostVersion = hostCompatibility.hostVersion;
	const agentConfigs = useHostAgentConfigs({
		machineId: host?.machineId ?? null,
		hostUrl,
	});
	useEffect(() => {
		if (!id || isResolving || !host) return;
		setDraftAttachmentHome(workspaceDraftKey(id), cloud ? "cloud" : "host");
	}, [id, isResolving, host, cloud]);
	const { renameWorkspace, deleteWorkspace, copyId, copyLink, shareWorkspace } =
		useWorkspaceHeaderActions(workspace, host);
	const pinned = usePinnedWorkspacesStore((state) =>
		id ? id in state.pinnedAt : false,
	);
	const togglePin = usePinnedWorkspacesStore((state) => state.togglePin);
	const setManualUnread = useUnreadWorkspacesStore(
		(state) => state.setManualUnread,
	);

	useEffect(() => {
		if (!id) return;
		posthog.capture("workspace_opened", {
			workspace_id: id,
			source: router.canGoBack() ? "list" : "deeplink",
		});
	}, [id, router]);

	// The + sheet lands back here via dismissTo with the new session in
	// ?tab= — adopt it once its row arrives, since the terminals query hasn't
	// heard of the session when the sheet closes. Otherwise pin whatever ended
	// up active, including the implicit first row: without the pin, reordering
	// in the sessions sheet moves a different row into first place and the
	// terminal you're watching switches out from under you. One effect, so the
	// adoption outranks the pin — as separate effects the pin re-asserted the
	// old tab in the same commit the fresh row arrived, and the new session
	// never activated.
	const adoptedTabRef = useRef<string | null>(null);
	// A manual pick while the ?tab= row is still pending consumes the
	// adoption — the arriving row must not yank the user off their choice.
	const pickTerminal = useCallback(
		(terminalId: string) => {
			adoptedTabRef.current = params.tab ?? null;
			setPickedTerminalId(terminalId);
			if (terminalId !== activeTerminalId) {
				posthog.capture("session_switched", {
					workspace_id: id ?? null,
					source: "header_menu",
				});
			}
		},
		[params.tab, activeTerminalId, id],
	);
	useEffect(() => {
		if (
			params.tab &&
			adoptedTabRef.current !== params.tab &&
			rows.some((row) => row.terminalId === params.tab)
		) {
			adoptedTabRef.current = params.tab;
			setPickedTerminalId(params.tab);
			return;
		}
		if (activeTerminalId) setPickedTerminalId(activeTerminalId);
	}, [params.tab, rows, activeTerminalId]);

	// Opening the workspace reads it, the way clicking a desktop sidebar row
	// does — the mark is only there to bring you back here.
	const clearManualUnread = useUnreadWorkspacesStore(
		(state) => state.clearManualUnread,
	);
	useEffect(() => {
		if (id) clearManualUnread(id);
	}, [id, clearManualUnread]);
	const markCloudRead = useUnreadWorkspacesStore(
		(state) => state.markCloudRead,
	);
	const cloudAgentStatusAt = cloud?.agentStatusAt?.getTime() ?? null;
	useEffect(() => {
		if (id && cloudAgentStatusAt !== null)
			markCloudRead(id, cloudAgentStatusAt);
	}, [id, cloudAgentStatusAt, markCloudRead]);

	// Port of desktop's useClearActivePaneAttention: viewing the tab clears
	// its `review` state by advancing the seen mark to the binding's last
	// event (host clock — never the device clock).
	const markTerminalSeen = useTerminalSeenStore(
		(state) => state.markTerminalSeen,
	);
	const activeRow = rows.find((row) => row.terminalId === activeTerminalId);
	const activeIsChat = activeRow?.kind === "chat";
	const activeChatClosed = activeRow?.chat?.live === false;
	const freshChat =
		activeTerminalId !== null &&
		params.fresh === activeTerminalId &&
		!activeIsChat;
	const [freshTimedOut, setFreshTimedOut] = useState(false);
	useEffect(() => {
		setFreshTimedOut(false);
		if (!freshChat) return;
		const timer = setTimeout(
			() => setFreshTimedOut(true),
			PENDING_CREATE_SESSION_TIMEOUT_MS,
		);
		return () => clearTimeout(timer);
	}, [freshChat]);
	const freshStuck =
		freshChat &&
		freshChatStuck({
			listFailed: terminalsFailed,
			unreachable: sandboxUnreachable,
			timedOut: freshTimedOut,
		});
	const listedAfterAll = failedCreate !== null && cloud !== null;
	useEffect(() => {
		const creates = usePendingCloudCreatesStore.getState();
		const failure = id ? creates.byId[id]?.failure : null;
		if (!id || !listedAfterAll || !failure) return;
		const typed =
			useComposerDraftsStore.getState().draftsByKey[workspaceDraftKey(id)]
				?.text ?? "";
		const { launch, draft } = landedAfterAll(failure, typed);
		creates.put(id, { failure: null, draft: null, launch });
		if (draft === null) return;
		composerRef.current?.clear();
		if (draft) composerRef.current?.appendDraft(draft);
	}, [id, listedAfterAll]);
	useEffect(
		() => () => {
			if (id) usePendingCloudCreatesStore.getState().put(id, { failure: null });
		},
		[id],
	);
	const returnDraft = useCallback(
		(text: string) => {
			if (!id || !text) return;
			if (composerRef.current) return composerRef.current.appendDraft(text);
			const creates = usePendingCloudCreatesStore.getState();
			const waiting = creates.byId[id]?.draft;
			creates.put(id, { draft: waiting ? `${waiting}\n\n${text}` : text });
		},
		[id],
	);
	const endLaunch = useCallback(
		(lost: boolean) => {
			if (!id) return;
			returnDraft(dropLaunch(id, lost ? "lost" : "chat"));
		},
		[id, returnDraft],
	);
	const startedAt = launch?.startedAt;
	useEffect(() => {
		if (!id || stage === "chat") return;
		if (stage === "ended") return returnDraft(dropLaunch(id));
		if (!startedAt) return;
		const timer = setTimeout(
			() => returnDraft(dropLaunch(id)),
			startedAt + LAUNCH_BACKSTOP_MS - Date.now(),
		);
		return () => clearTimeout(timer);
	}, [id, stage, startedAt, returnDraft]);
	const sessionsUnknown = !listed || (cloud !== null && isResolving);
	const knownKind: SessionTabKind | null = activeRow
		? activeRow.kind
		: activeTerminalId !== null && activeTerminalId === rememberedTerminalId
			? (rememberedKind ?? null)
			: null;
	const storedChat = useStoredChatSnapshot({
		workspaceId: cloud ? (id ?? null) : null,
		sessionId: activeTerminalId,
		kind: knownKind,
		fetch: cloud !== null && sessionsUnknown && !launching,
	});
	const tabKind = knownKind ?? (storedChat.isChat ? "chat" : null);
	// Remembered here rather than in the menu handler: every route into a
	// session ends at this value — the sessions menu, the sessions sheet, a new
	// session's ?tab=, the fallback when the one you were on exits — and the
	// effect writes once per change instead of once per render.
	const setLastSessionTab = useLastSessionTabStore(
		(state) => state.setLastSessionTab,
	);
	useEffect(() => {
		if (id && activeTerminalId) {
			setLastSessionTab(id, activeTerminalId, tabKind);
		}
	}, [id, activeTerminalId, tabKind, setLastSessionTab]);
	const storedChatFits =
		sessionsUnknown &&
		!activeIsChat &&
		!hostCompatibility.incompatible &&
		!(cloud && sandboxRefusal);
	const storedChatReady =
		storedChatFits &&
		(storedChat.snapshot !== null || (storedChat.failed && storedChat.isChat));
	const storedChatView = storedChatShown({
		sessionId: activeTerminalId,
		fits: storedChatFits,
		storedLoaded: storedChatReady,
		hostKnown: host !== null,
		waking: wakingFromIdle,
		chat:
			storedChat.isChat || (cloud !== null && tabKind === "chat")
				? true
				: storedChat.loading
					? null
					: false,
	});
	const showStoredChat = storedChatView === "chat";
	const chatShown =
		activeIsChat || showStoredChat || launching || failedCreate !== null;
	useEffect(() => {
		if (
			tabsHydrated &&
			storedChatReady &&
			!activeTerminalId &&
			storedChat.sessionId
		) {
			setPickedTerminalId(storedChat.sessionId);
		}
	}, [tabsHydrated, storedChatReady, activeTerminalId, storedChat.sessionId]);
	const pendingPrompts = usePendingPromptsStore((state) =>
		activeTerminalId
			? (state.bySession[activeTerminalId] ?? NO_PENDING_PROMPTS)
			: NO_PENDING_PROMPTS,
	);
	const clearPendingPrompts = useCallback(() => {
		if (activeTerminalId) {
			usePendingPromptsStore.getState().clear(activeTerminalId);
		}
	}, [activeTerminalId]);
	const [storedChatOf, setStoredChatOf] = useState<Record<string, string>>({});
	const activeChatId = activeIsChat ? activeTerminalId : null;
	const chatRunning = useActiveChatRunning(activeChatId);
	const stopChat = useCallback(() => {
		if (activeChatId) useActiveChatStore.getState().stop(activeChatId);
	}, [activeChatId]);
	const slashCommands = useSlashCommands({
		machineId: host?.machineId ?? null,
		hostUrl,
		workspaceId: id ?? null,
		agent: activeRow?.definitionId ?? activeRow?.agentId ?? null,
	});
	useEffect(() => {
		if (activeRow?.attention !== "review") return;
		if (activeRow.lastEventAt === null) return;
		markTerminalSeen(activeRow.terminalId, activeRow.lastEventAt);
	}, [activeRow, markTerminalSeen]);

	// A cloud workspace exists on screen before its sandbox is even addressed;
	// the menu would offer sessions on one that isn't reachable yet.
	const menuRows = cloud && !host ? [] : rows;
	const sessionsBadge = sessionsNeedingMe(menuRows, activeTerminalId);
	const attentionLabel = useAttentionLabel();

	const invalidateTerminals = useCallback(() => {
		if (!host) return;
		void queryClient.invalidateQueries({
			queryKey: getHostTerminalsQueryKey(host.machineId),
		});
	}, [host, queryClient]);

	useEffect(() => {
		if (!deadShell || !hostUrl || !id) return;
		dispatchRestart({ type: "start", id: deadShell });
		getHostServiceClientByUrl(hostUrl)
			.terminal.createSession.mutate({ workspaceId: id, terminalId: deadShell })
			.then(invalidateTerminals, () =>
				dispatchRestart({ type: "failed", id: deadShell }),
			);
	}, [deadShell, hostUrl, id, invalidateTerminals]);
	useEffect(() => {
		if (!restartedShell) return;
		const timer = setTimeout(
			() => dispatchRestart({ type: "lapsed", id: restartedShell }),
			WAKE_SETTLE_MS,
		);
		return () => clearTimeout(timer);
	}, [restartedShell]);

	const endFresh = useCallback(
		() => router.setParams({ fresh: undefined }),
		[router],
	);
	const activeTerminalRef = useRef(activeTerminalId);
	activeTerminalRef.current = activeTerminalId;
	useEffect(() => {
		const terminalId = params.fresh;
		const started = terminalId ? chatStart(terminalId) : null;
		if (!terminalId || !started) return;
		let live = true;
		started.then(
			(sessionId) => {
				if (!live) return;
				router.setParams(
					activeTerminalRef.current === terminalId
						? { tab: sessionId, fresh: sessionId }
						: { fresh: undefined },
				);
			},
			(error: unknown) => {
				if (!live) return;
				router.setParams({ fresh: undefined });
				Alert.alert(
					t({ message: "Could not start session" }),
					errorCopy(error),
				);
			},
		);
		return () => {
			live = false;
			if (!usePendingPromptsStore.getState().bySession[terminalId])
				forgetChatStart(terminalId);
		};
	}, [params.fresh, router, t]);
	const openSession = useCallback(
		(sessionId: string) => {
			router.setParams({ tab: sessionId });
			invalidateTerminals();
		},
		[router, invalidateTerminals],
	);

	// Opening a finished chat starts its agent session again, as reopening a
	// desktop chat pane does. The resumed chat replaces the finished one.
	const holdReplacement = useReplacementHold(hostUrl, host);
	const activeTabRef = useRef(activeTerminalId);
	activeTabRef.current = activeTerminalId;
	const resumeReplaced = useCallback(
		(
			chat: {
				sessionId: string;
				harness: string;
				harnessSessionId: string;
			},
			commandId: string,
		) => {
			if (!hostUrl || !id) return;
			resumeChat({
				transport: getChatTransport(hostUrl),
				workspaceId: id,
				chat,
				commandId,
			})
				.then(async (sessionId) => {
					setStoredChatOf((current) => ({
						...current,
						[sessionId]: current[chat.sessionId] ?? chat.sessionId,
					}));
					const prompts = usePendingPromptsStore.getState();
					prompts.move(chat.sessionId, sessionId);
					await holdReplacement(sessionId).catch((error: unknown) => {
						prompts.move(sessionId, chat.sessionId);
						throw error;
					});
					prompts.move(chat.sessionId, sessionId);
					const tab = activeTabRef.current;
					if (tab === chat.sessionId || tab === sessionId)
						openSession(sessionId);
				})
				.catch((error: unknown) =>
					Alert.alert(
						t({ message: "Could not resume the chat" }),
						errorCopy(error),
						[
							{ text: t({ message: "Cancel" }), style: "cancel" },
							{
								text: t({ message: "Retry" }),
								onPress: () => resumeReplaced(chat, randomUUID()),
							},
						],
					),
				);
		},
		[hostUrl, id, holdReplacement, openSession, t],
	);
	const resumingChatRef = useRef<string | null>(null);
	useEffect(() => {
		const chat = activeRow?.kind === "chat" ? activeRow.chat : undefined;
		if (!activeRow || !chat || chat.live || !chat.harnessSessionId) return;
		if (!hostUrl || !id || resumingChatRef.current === activeRow.terminalId)
			return;
		resumingChatRef.current = activeRow.terminalId;
		resumeReplaced(
			{
				sessionId: activeRow.terminalId,
				harness: chat.harness,
				harnessSessionId: chat.harnessSessionId,
			},
			randomUUID(),
		);
	}, [activeRow, hostUrl, id, resumeReplaced]);

	// Prompts queued before the box said this session is a terminal go to it.
	const sendQueuedToTerminal = useCallback(
		(terminalId: string) => {
			if (!hostUrl || !id) return;
			const terminal = getHostServiceClientByUrl(hostUrl).terminal;
			void sendQueued({
				key: terminalId,
				next: () =>
					usePendingPromptsStore.getState().bySession[terminalId]?.[0],
				send: (content) =>
					terminal.send.mutate({
						terminalId,
						workspaceId: id,
						text: content
							.flatMap((part) => (part.type === "text" ? [part.text] : []))
							.join(""),
					}),
				sent: (content) =>
					usePendingPromptsStore.getState().remove(terminalId, content),
			}).catch((error: unknown) =>
				Alert.alert(t({ message: "Could not send" }), errorCopy(error), [
					{
						text: t({ message: "Discard" }),
						style: "destructive",
						onPress: () => usePendingPromptsStore.getState().clear(terminalId),
					},
					{
						text: t({ message: "Retry" }),
						onPress: () => sendQueuedToTerminal(terminalId),
					},
				]),
			);
		},
		[hostUrl, id, t],
	);
	const queuedTerminalId =
		activeRow && activeRow.kind !== "chat" && pendingPrompts.length > 0
			? activeRow.terminalId
			: null;
	useEffect(() => {
		if (queuedTerminalId) sendQueuedToTerminal(queuedTerminalId);
	}, [queuedTerminalId, sendQueuedToTerminal]);

	const [refreshing, setRefreshing] = useState(false);
	const onRefresh = useCallback(async () => {
		setRefreshing(true);
		await queryClient
			.refetchQueries({ queryKey: ["host-service", "workspaces", "list"] })
			.catch(() => {});
		invalidateTerminals();
		void queryClient.invalidateQueries({ queryKey: ["cloud"] });
		setRefreshing(false);
	}, [queryClient, invalidateTerminals]);

	const openAddMenu = useCallback(() => {
		router.push(`/(authenticated)/workspace/${id}/new-session`);
	}, [router, id]);

	const openActions = useCallback(() => {
		router.push(`/(authenticated)/workspace/${id}/actions`);
	}, [router, id]);

	const openSessions = useCallback(() => {
		router.push(
			`/(authenticated)/workspace/${id}/sessions?active=${activeTerminalId ?? ""}`,
		);
	}, [router, id, activeTerminalId]);

	const killTerminal = useCallback(
		(terminalId: string) => {
			if (!hostUrl || !id) return;
			const row = rows.find((candidate) => candidate.terminalId === terminalId);
			const closing =
				row?.kind === "chat"
					? getChatTransport(hostUrl).closeSession({
							sessionId: terminalId,
							userClosed: true,
						})
					: getHostServiceClientByUrl(hostUrl).terminal.killSession.mutate({
							terminalId,
							workspaceId: id,
						});
			void closing
				// A kill that fails leaves the session where it was, which reads as
				// the tap having missed.
				.catch((cause: unknown) =>
					Alert.alert(
						t({
							message: "Could not close the session",
						}),
						errorCopy(cause),
					),
				)
				.finally(invalidateTerminals);
		},
		[id, hostUrl, rows, invalidateTerminals, t],
	);

	// Closing a session kills an agent mid-task, so it asks first.
	const confirmCloseTerminal = useCallback(
		(terminalId: string) => {
			const row = rows.find((candidate) => candidate.terminalId === terminalId);
			Alert.alert(
				t({
					message: "Close session",
				}),
				row?.title,
				[
					{
						text: t({ message: "Cancel" }),
						style: "cancel",
					},
					{
						text: t({ message: "Close" }),
						style: "destructive",
						onPress: () => killTerminal(terminalId),
					},
				],
			);
		},
		[rows, killTerminal, t],
	);

	// --- active terminal connection (one live stream; tabs switch it) ---
	const terminalRef = useRef<TerminalWebViewHandle>(null);
	const chatRef = useRef<ChatSessionViewHandle>(null);
	const [connectionState, setConnectionState] =
		useState<TerminalConnectionState>("connecting");
	// Reported by the composer itself: it draws in an overlay and takes no
	// layout space here, so nothing below can measure it.
	const [composerHeight, setComposerHeight] = useState(0);
	const [keyboardHeight, setKeyboardHeight] = useState(0);
	const [composerActive, setComposerActive] = useState(false);
	const [typingInTerminal, setTypingInTerminal] = useState<string | null>(null);
	const composerRef = useRef<ComposerHandle>(null);
	const shareAnchorRef = useRef<ViewInstance>(null);
	const [select, setSelect] = useState<TerminalSelectState>({
		active: false,
		hasSelection: false,
	});
	const [atBottom, setAtBottom] = useState(true);
	// seq gives each notice its own identity: a repeat copy while "Copied" is
	// still up remounts HeaderNotice, restarting its timer.
	const [notice, setNotice] = useState<{ text: string; seq: number } | null>(
		null,
	);
	const hideNotice = useCallback(() => setNotice(null), []);
	const composerActiveRef = useRef(false);
	composerActiveRef.current = composerActive;
	const dismissComposer = useCallback(() => {
		if (composerActiveRef.current) composerRef.current?.blur();
	}, []);
	const handleCopied = useCallback(
		() =>
			setNotice((prev) => ({
				text: t({ message: "Copied" }),
				seq: (prev?.seq ?? 0) + 1,
			})),
		[t],
	);

	const renameTerminal = useCallback(
		(terminalId: string, title: string) => {
			if (!hostUrl || !id) return;
			void getHostServiceClientByUrl(hostUrl)
				.terminal.rename.mutate({
					terminalId,
					workspaceId: id,
					title,
				})
				.catch((cause: unknown) =>
					Alert.alert(
						t({
							message: "Could not rename the session",
						}),
						errorCopy(cause),
					),
				)
				.finally(invalidateTerminals);
		},
		[id, hostUrl, invalidateTerminals, t],
	);

	const promptRenameTerminal = useCallback(
		(terminalId: string) => {
			const row = rows.find((candidate) => candidate.terminalId === terminalId);
			void prompt({
				title: t({
					message: "Rename session",
				}),
				message: t({
					message:
						"Leave it empty to go back to the name the terminal reports.",
				}),
				defaultValue: row?.customTitle ?? "",
				cancelText: t({ message: "Cancel" }),
				confirmText: t({ message: "Save" }),
			}).then((value) => {
				if (value !== null) renameTerminal(terminalId, value);
			});
		},
		[rows, renameTerminal, t],
	);

	const copyTerminalId = useCallback(
		(terminalId: string) => {
			void Clipboard.setStringAsync(terminalId).then(handleCopied);
			posthog.capture("session_id_copied", { workspace_id: id ?? null });
		},
		[handleCopied, id],
	);

	useEffect(() => {
		const animate = (event: KeyboardEvent) =>
			LayoutAnimation.configureNext({
				duration: event.duration || 250,
				update: { type: LayoutAnimation.Types.keyboard },
			});
		// Change-frame, not just show: on iPad the keyboard docks, undocks,
		// floats and splits without ever hiding.
		const change = Keyboard.addListener("keyboardWillChangeFrame", (event) => {
			animate(event);
			setKeyboardHeight(
				keyboardOverlap(event.endCoordinates, Dimensions.get("window").height),
			);
		});
		const hide = Keyboard.addListener("keyboardWillHide", (event) => {
			animate(event);
			setKeyboardHeight(0);
		});
		return () => {
			change.remove();
			hide.remove();
		};
	}, []);

	const composerBottom = keyboardHeight > 0 ? keyboardHeight : insets.bottom;

	const handleControl = useCallback(
		(message: TerminalControlMessage) => {
			// Session ended under us — refresh the tab row; the active tab falls
			// back to the next session automatically.
			if (message.type === "exit") invalidateTerminals();
		},
		[invalidateTerminals],
	);

	// Submits go through the host's terminal.send instead of the attached
	// stream. An Enter written together with the text arrives in the same read,
	// and a TUI agent takes that burst for a paste — the message lands in the
	// draft with a newline appended instead of being submitted (#6284). The host
	// separates and delays the Enter, and frames the text as a bracketed paste
	// only when the running program actually has that mode on.
	const handleSubmit = useCallback(
		async (text: string, attachments: PromptInputAttachmentItem[] = []) => {
			if (failedCreate && id) {
				if (!text.trim()) return;
				composerRef.current?.blur();
				createCloudWorkspace.mutate({
					...failedCreate.request,
					message: { text, attachments: [] },
				});
				return;
			}
			if (blankChat && hostUrl && id) {
				if (!text.trim()) return;
				composerRef.current?.blur();
				if (blankStart) {
					usePendingPromptsStore
						.getState()
						.queue(await blankStart.session, [{ type: "text", text }]);
					return;
				}
				const session = (async () => {
					const prefs = useNewSessionPreferencesStore.getState();
					const configs = agentConfigs.data ?? [];
					const preset =
						configs.find((config) => config.presetId === prefs.agentId) ??
						configs.find((config) => config.presetId === DEFAULT_AGENT_ID);
					const agent = preset?.presetId ?? prefs.agentId;
					const { model, effort } = resolveAgentLaunchPreferences(
						preset ? agentLaunchPresetId(preset) : agent,
						prefs.modelByAgent,
						prefs.effortByAgent,
					);
					const chat =
						(await resolveAcpChatEnabled()) &&
						acpHarnessForPreset(agent) !== undefined &&
						hostStartsChats(hostVersion);
					const client = getHostServiceClientByUrl(hostUrl);
					const result = await client.agents.run.mutate({
						workspaceId: id,
						agent,
						prompt: text,
						model: model?.id,
						...(chat ? { surface: "chat" as const } : { effort: effort?.id }),
					});
					if (result.chatSessionId)
						openDesktopChatTab(client, id, result.chatSessionId);
					const sessionId = result.chatSessionId ?? result.sessionId;
					openSession(sessionId);
					return sessionId;
				})();
				setBlankStart({
					snapshot: launchTranscript(text, Date.now()),
					session,
				});
				await session.catch((error: unknown) => {
					setBlankStart(null);
					throw error;
				});
				return;
			}
			if (
				(showStoredChat || launching || activeChatClosed || freshChat) &&
				activeTerminalId
			) {
				if (!text.trim()) return;
				usePendingPromptsStore
					.getState()
					.queue(activeTerminalId, [{ type: "text", text }]);
				composerRef.current?.blur();
				return;
			}
			if (!hostUrl || !activeTerminalId || !id) {
				throw new Error("Terminal is not connected");
			}
			if (activeIsChat) {
				if (!chatRef.current) throw new Error("Chat is not connected");
				const host = getHostServiceClientByUrl(hostUrl);
				const home = cloud ? "cloud" : "host";
				const parts = await chatAttachmentParts({
					home,
					readsParts: hostReadsAttachmentParts(hostVersion),
					files: toAttachmentFiles(attachments),
					deps: {
						awaitUploads: () =>
							awaitAttachmentUploads(workspaceDraftKey(id), attachments),
						// A cloud box resolves only the files attached to it.
						attachFiles: (fileIds) =>
							apiClient.cloudWorkspace.attachFiles.mutate({ id, fileIds }),
						importFromCloud: (fileIds) =>
							host.attachments.importFromCloud.mutate({ fileIds }),
						hostUpload: (input) => host.attachments.upload.mutate(input),
					},
				}).catch((error: unknown) => {
					posthog.capture("attachments_send_failed", {
						surface: "chat",
						home,
						error: rawErrorMessage(error),
					});
					throw error;
				});
				if (parts.length > 0)
					posthog.capture("attachments_sent", {
						surface: "chat",
						home,
						count: parts.length,
					});
				await chatRef.current.send(text, parts);
				composerRef.current?.blur();
				return;
			}
			await getHostServiceClientByUrl(hostUrl).terminal.send.mutate({
				terminalId: activeTerminalId,
				workspaceId: id,
				text,
			});
		},
		[
			blankChat,
			blankStart,
			agentConfigs.data,
			openSession,
			resolveAcpChatEnabled,
			hostUrl,
			activeTerminalId,
			id,
			showStoredChat,
			freshChat,
			activeChatClosed,
			launching,
			activeIsChat,
			cloud,
			hostVersion,
			failedCreate,
			createCloudWorkspace,
		],
	);

	const handleQuickKey = useCallback(
		(key: TerminalQuickKey) => {
			if (key.submits) {
				void handleSubmit("").catch(() => undefined);
				return;
			}
			if (key.data) terminalRef.current?.sendInput(key.data);
		},
		[handleSubmit],
	);

	useEffect(() => {
		if (connectionState !== "error" && connectionState !== "denied") return;
		posthog.capture("terminal_connect_failed", {
			workspace_id: id ?? null,
			terminal_id: activeTerminalId,
			category: connectionState,
		});
	}, [connectionState, id, activeTerminalId]);

	const wakingMessage = t({
		message:
			"This cloud workspace is waking up, which can take up to 30 seconds after it has been idle.",
	});
	const bannerDescriptor = STATE_BANNERS[connectionState];
	const banner =
		wakingFromIdle &&
		(connectionState === "connecting" || connectionState === "reconnecting")
			? wakingMessage
			: bannerDescriptor
				? i18n._(bannerDescriptor)
				: undefined;

	// A stopped sandbox refused everything asked of it before the wake landed.
	const wakeState = useMemo(
		() => ({ waking: sandboxWaking, unreachable: sandboxUnreachable }),
		[sandboxWaking, sandboxUnreachable],
	);
	const lastWakeState = useRef(wakeState);
	useEffect(() => {
		if (wakeLanded(lastWakeState.current, wakeState)) {
			invalidateTerminals();
			void queryClient.invalidateQueries({
				queryKey: ["host-service", "workspaces", "list"],
			});
			terminalRef.current?.retry();
		}
		lastWakeState.current = wakeState;
	}, [wakeState, invalidateTerminals, queryClient]);
	const voiceActive = useVoiceActive();
	const showComposer =
		(failedCreate !== null ||
			blankChat ||
			(activeTerminalId !== null &&
				(host !== null || showStoredChat || launching))) &&
		!hostCompatibility.incompatible;
	const returnedDraft = usePendingCloudCreatesStore(
		(state) => (id && state.byId[id]?.draft) || null,
	);
	useEffect(() => {
		if (!id || !returnedDraft || !showComposer || !composerRef.current) return;
		composerRef.current.appendDraft(returnedDraft);
		usePendingCloudCreatesStore.getState().put(id, { draft: null });
	}, [id, returnedDraft, showComposer]);

	// The host resolves its own worktree; a path here is only the signal that
	// there is one to write into yet.
	const attachmentTarget = useMemo(
		() =>
			id && hostUrl && workspace?.worktreePath
				? {
						workspaceId: id,
						hostUrl,
						isCloud: cloud !== null,
						draftKey: workspaceDraftKey(id),
					}
				: null,
		[id, hostUrl, workspace, cloud],
	);

	// The chip beside the quick keys, or nothing. Mark and colour both come off
	// the newest pull request, the way the pill this replaced did.
	const pullRequestStatusNow = pullRequests[0]
		? pullRequestStatus(pullRequests[0])
		: null;
	const pullRequestIconUri = usePullRequestIconUri(pullRequestStatusNow);
	const pullRequestAction = useMemo((): ComposerQuickKeysAction | undefined => {
		const latest = pullRequests[0];
		if (!latest) return undefined;
		const status = pullRequestStatus(latest);
		// Named, not `pullRequests.length` inline: the macro takes the
		// placeholder's name from the expression, and a member access would
		// rewrite the catalog's {count} to {0} and strand every translation.
		const count = pullRequests.length;
		return {
			symbol: PULL_REQUEST_SYMBOL[status],
			iconUri: pullRequestIconUri ?? undefined,
			tint: status,
			label:
				count === 1
					? t({
							message: "View pull request",
						})
					: t({
							message: `View ${count} pull requests`,
						}),
		};
	}, [pullRequests, pullRequestIconUri, t]);

	const pullRequestCount = pullRequests.length;
	const latestPullRequestDiffstat = usePullRequestDiffstat({
		pullRequest: pullRequests[0],
	});
	const chatPullRequestChip = pullRequestStatusNow
		? {
				label: t({
					message: plural(pullRequestCount, { one: "# PR", other: "# PRs" }),
				}),
				status: pullRequestStatusNow,
				diffstat: latestPullRequestDiffstat,
			}
		: undefined;

	// One PR goes straight to it; a history goes to the list. Captured by hand
	// because the tap lands in SwiftUI, where RN autocapture cannot see it.
	const openPullRequests = useCallback(() => {
		posthog.capture("pull_requests_opened", {
			workspace_id: id ?? null,
			count: pullRequests.length,
		});
		if (pullRequests.length > 1) {
			router.push({
				pathname: "/workspace/[id]/pull-requests",
				params: { id },
			});
			return;
		}
		const [pullRequest] = pullRequests;
		router.push({
			pathname: "/workspace/[id]/pull-request/[pullRequestId]",
			params: {
				id,
				pullRequestId: String(pullRequest?.prNumber ?? ""),
				...(pullRequest
					? { owner: pullRequest.repoOwner, repo: pullRequest.repoName }
					: {}),
			},
		});
	}, [id, pullRequests, router]);

	// Full-body takeover while the enqueued create is unresolved — the
	// mobile equivalent of desktop's layout gate: same route, no navigation,
	// and none of the chrome that assumes a workspace exists (sessions menu,
	// composer, sheets). The native header stays so back keeps working.
	if ((isCreating || createFailed) && pendingCreate) {
		const { projectName } = pendingCreate.input.target;
		const subtitle = pendingCreate.input.branchLabel
			? `${projectName} · ${pendingCreate.input.branchLabel}`
			: projectName;
		return (
			<View className="bg-background flex-1">
				<Stack.Screen
					options={{
						...headerOptions,
						title: t({
							message: "New workspace",
						}),
					}}
				/>
				{createFailed && pendingCreate.failure ? (
					<WorkspaceCreateFailedState
						subtitle={subtitle}
						failure={pendingCreate.failure}
						checking={retryingCreate}
						prompt={pendingCreate.input.message.text.trim()}
						onRetry={() => void retryCreate()}
						onDismiss={dismissFailedCreate}
					/>
				) : (
					<WorkspaceCreatingState
						subtitle={subtitle}
						agentLabel={pendingCreate.input.agentLabel}
						startedAt={pendingCreate.startedAt}
						workspaceResolved={workspaceResolved}
						isSession={pendingCreate.input.target.projectId === null}
						onBackHome={() => router.back()}
					/>
				)}
			</View>
		);
	}

	return (
		<View className="bg-background flex-1">
			<Stack.Screen
				options={{
					...headerOptions,
					headerTransparent: chatShown && contentScrollsUnderHeader,
					title:
						workspace?.name ??
						cloud?.name ??
						archivedCloud?.name ??
						(failedCreate ? CLOUD_WORKSPACE_FALLBACK_NAME : ""),
					headerTitle: notice
						? () => (
								<HeaderNotice
									key={notice.seq}
									onHidden={hideNotice}
									text={notice.text}
									visibleFor={NOTICE_MS}
								/>
							)
						: workspace
							? pressableTitle(openActions)
							: undefined,
				}}
			/>

			{workspace ? <TitlePress onPress={openActions} /> : null}
			{workspace ? (
				<HeaderToolbar placement="right">
					<HeaderToolbar.Menu
						accessibilityLabel={t({ message: "Sessions" })}
						icon="sessions"
						badge={sessionsBadge}
					>
						{menuRows.map((row) => (
							<HeaderToolbar.MenuAction
								key={row.terminalId}
								image={row.agentId ? agentIconSource(row.agentId) : undefined}
								icon={row.kind === "chat" ? undefined : "terminal"}
								isOn={row.terminalId === activeTerminalId}
								subtitle={
									row.attention ? attentionLabel(row.attention) : undefined
								}
								onPress={() => pickTerminal(row.terminalId)}
							>
								{row.title}
							</HeaderToolbar.MenuAction>
						))}
						<HeaderToolbar.MenuSection>
							<HeaderToolbar.MenuAction icon="add" onPress={openAddMenu}>
								{t({ message: "New session" })}
							</HeaderToolbar.MenuAction>
							<HeaderToolbar.MenuAction icon="sessions" onPress={openSessions}>
								{t({ message: "Manage sessions" })}
							</HeaderToolbar.MenuAction>
						</HeaderToolbar.MenuSection>
						{activeRow ? (
							<HeaderToolbar.MenuSection>
								{activeRow.kind === "chat" ? null : (
									<HeaderToolbar.MenuAction
										icon="rename"
										onPress={() => promptRenameTerminal(activeRow.terminalId)}
									>
										{t({ message: "Rename session" })}
									</HeaderToolbar.MenuAction>
								)}
								<HeaderToolbar.MenuAction
									icon="copy"
									onPress={() => copyTerminalId(activeRow.terminalId)}
								>
									{t({ message: "Copy session ID" })}
								</HeaderToolbar.MenuAction>
								<HeaderToolbar.MenuAction
									icon="close"
									destructive
									onPress={() => confirmCloseTerminal(activeRow.terminalId)}
								>
									{t({ message: "Close session" })}
								</HeaderToolbar.MenuAction>
							</HeaderToolbar.MenuSection>
						) : null}
					</HeaderToolbar.Menu>
					<HeaderToolbar.Menu
						icon="more"
						accessibilityLabel={t({ message: "Workspace actions" })}
					>
						<HeaderToolbar.MenuAction icon="info" onPress={openActions}>
							{t({ message: "Workspace details" })}
						</HeaderToolbar.MenuAction>
						<HeaderToolbar.MenuAction
							icon="rename"
							onPress={() => void renameWorkspace()}
						>
							{t({ message: "Rename" })}
						</HeaderToolbar.MenuAction>
						<HeaderToolbar.MenuAction
							icon={pinned ? "unpin" : "pin"}
							onPress={() => id && togglePin(id)}
						>
							{pinned ? t({ message: "Unpin" }) : t({ message: "Pin" })}
						</HeaderToolbar.MenuAction>
						<HeaderToolbar.MenuAction
							icon="markUnread"
							onPress={() => id && setManualUnread(id)}
						>
							{t({ message: "Mark as Unread" })}
						</HeaderToolbar.MenuAction>
						<HeaderToolbar.MenuSection>
							<HeaderToolbar.Submenu icon="copy" title={t({ message: "Copy" })}>
								<HeaderToolbar.MenuAction
									onPress={() => copyLink(handleCopied)}
								>
									{t({ message: "Copy link" })}
								</HeaderToolbar.MenuAction>
								<HeaderToolbar.MenuAction onPress={() => copyId(handleCopied)}>
									{t({ message: "Copy ID" })}
								</HeaderToolbar.MenuAction>
							</HeaderToolbar.Submenu>
							<HeaderToolbar.MenuAction
								icon="share"
								onPress={() => shareWorkspace(anchorOf(shareAnchorRef))}
							>
								{t({ message: "Share" })}
							</HeaderToolbar.MenuAction>
						</HeaderToolbar.MenuSection>
						<HeaderToolbar.MenuSection>
							{cloud ? (
								<HeaderToolbar.MenuAction
									icon="archive"
									onPress={deleteWorkspace}
								>
									{t({ message: "Archive workspace" })}
								</HeaderToolbar.MenuAction>
							) : (
								<HeaderToolbar.MenuAction
									icon="delete"
									destructive
									onPress={deleteWorkspace}
								>
									{t({ message: "Delete workspace" })}
								</HeaderToolbar.MenuAction>
							)}
						</HeaderToolbar.MenuSection>
					</HeaderToolbar.Menu>
				</HeaderToolbar>
			) : null}

			{banner && activeTerminalId && host && !chatShown ? (
				<View className="bg-muted px-3 py-1.5">
					<Text className="text-muted-foreground text-center text-xs">
						{banner}
					</Text>
				</View>
			) : null}
			{connectionState === "error" && activeTerminalId && host && !chatShown ? (
				<View className="bg-muted flex-row items-center justify-center gap-3 px-3 py-1.5">
					<Text className="text-muted-foreground text-xs">
						<Trans>Connection failed.</Trans>
					</Text>
					<Pressable onPress={() => terminalRef.current?.retry()}>
						<Text className="text-foreground text-xs font-medium">
							<Trans>Retry</Trans>
						</Text>
					</Pressable>
				</View>
			) : null}

			<View
				className="flex-1"
				style={{
					// The terminal has to clear everything stacked at the bottom or its
					// own prompt hides behind the composer.
					marginBottom: showComposer
						? composerHeight + composerBottom
						: composerBottom,
				}}
			>
				{hostCompatibility.incompatible ? (
					<WorkspacePlaceholder
						body={t({
							message: `${host?.name ?? t({ message: "This host" })} is running host service ${hostCompatibility.hostVersion} — this app needs ${hostCompatibility.minVersion} or newer. Update ${appName} on that machine.`,
						})}
						icon={TriangleAlert}
						onRefresh={onRefresh}
						refreshing={refreshing}
						title={t({
							message: "This host needs an update",
						})}
					/>
				) : cloud && sandboxRefusal ? (
					<CloudRefusalPlaceholder
						message={sandboxRefusal}
						onRefresh={onRefresh}
						onRetry={retrySandbox}
						refreshing={refreshing}
					/>
				) : (failedCreate || launching || blankChat || freshChat) && id ? (
					<StoredChatView
						history="loaded"
						key={failedCreate ? "failed-create" : "launch"}
						loading={false}
						notice={
							failedCreate
								? { message: failedCreate.message }
								: stage === "unreachable" || freshStuck
									? {
											message: t({ message: "Couldn't reach workspace" }),
											action: t({ message: "Try again" }),
											retrying: sandboxRetrying,
											onRetry: () => {
												retrySandbox();
												invalidateTerminals();
											},
										}
									: undefined
						}
						empty={freshChat && !freshStuck && !failedCreate}
						onRefresh={blankChat ? onRefresh : undefined}
						onRetryHistory={retrySandbox}
						onTap={dismissComposer}
						pendingPrompts={failedCreate ? [] : pendingPrompts}
						refreshing={refreshing}
						snapshot={
							(!failedCreate && (launchSnapshot ?? blankStart?.snapshot)) ||
							NO_STORED_HISTORY
						}
						status={null}
						workspaceId={id}
					/>
				) : activeIsChat && activeTerminalId && host && hostUrl && id ? (
					<ChatSessionView
						fresh={params.fresh === activeTerminalId}
						onFreshEnd={endFresh}
						afterWake={wakeSettling && !storedChatOf[activeTerminalId]}
						holdPendingPrompts={activeChatClosed}
						onLaunchEnd={endLaunch}
						placeholder={
							launch?.sessionId === activeTerminalId
								? (launchSnapshot ?? undefined)
								: undefined
						}
						host={host}
						hostUrl={hostUrl}
						key={activeTerminalId}
						onOpenSession={openSession}
						onPendingPromptsSent={clearPendingPrompts}
						pendingPrompts={pendingPrompts}
						storedSessionId={storedChatOf[activeTerminalId] ?? activeTerminalId}
						onOpenPullRequests={openPullRequests}
						onTap={dismissComposer}
						pullRequestChip={chatPullRequestChip}
						ref={chatRef}
						sessionId={activeTerminalId}
						workspaceId={id}
					/>
				) : showStoredChat && activeTerminalId && id ? (
					<StoredChatView
						history={
							!storedChat.failed
								? "loaded"
								: storedChat.retrying
									? "retrying"
									: "failed"
						}
						hostUrl={hostUrl ?? undefined}
						key={activeTerminalId}
						onRetry={() => {
							retrySandbox();
							invalidateTerminals();
						}}
						onRetryHistory={storedChat.retry}
						onTap={dismissComposer}
						loading={
							storedChat.loading ||
							(!storedChat.snapshot &&
								!storedChat.failed &&
								!terminalsFailed &&
								!sandboxUnreachable)
						}
						pendingPrompts={pendingPrompts}
						snapshot={storedChat.snapshot ?? NO_STORED_HISTORY}
						status={
							sandboxUnreachable || (!sandboxWaking && terminalsFailed)
								? "reconnecting"
								: wakingFromIdle
									? "waking"
									: null
						}
						workspaceId={id}
					/>
				) : storedChatView === "pending" && !sandboxUnreachable ? (
					<Centered>
						<ActivityIndicator />
					</Centered>
				) : activeTerminalId && host && id ? (
					<>
						<TerminalWebView
							ref={terminalRef}
							workspaceId={id}
							terminalId={activeTerminalId}
							host={host}
							onStateChange={setConnectionState}
							onControl={handleControl}
							onSelectChange={setSelect}
							onCopied={handleCopied}
							onScrollChange={setAtBottom}
							onKeyboardFocusChange={(focused) =>
								setTypingInTerminal(focused ? activeTerminalId : null)
							}
							// Tap-to-dismiss without an overlay: a Pressable stacked over
							// the WebView also ate scroll drags, so the scrollback froze
							// whenever the keyboard was up. The page reports plain taps
							// instead, and drags stay with the terminal.
							onTap={dismissComposer}
						/>
						{/* The WebView swallows every touch that lands on it, so the back
						    swipe never starts over the terminal. This strip keeps a
						    finger's width of the left edge native, which is all UIKit
						    needs. Dragging further right stays the terminal's — WebKit
						    still owns those touches, so no drag over output can pop.
						    A Pressable rather than a plain View because an undrawn View
						    can be flattened away — leaving the edge to WebKit again. */}
						<Pressable
							// Silent to VoiceOver: it is always mounted, and a terminal
							// tap already dismisses the keyboard.
							accessible={false}
							className="absolute bottom-0 left-0 top-0 w-5"
							onPress={() => composerRef.current?.blur()}
						/>
						{/* After the dismiss target so it stays tappable with the
						    keyboard up, and hidden in select mode: the frozen snapshot
						    covers the viewport this would move. Always mounted — it
						    fades itself, which it cannot do if the parent unmounts it. */}
						<ScrollToBottomButton
							icon="arrowDown"
							visible={!atBottom && !select.active}
							onPress={() => {
								// The tap lands in SwiftUI, where RN autocapture cannot see
								// it — this surface only exists if it is captured by hand.
								posthog.capture("terminal_scrolled_to_bottom", {
									workspace_id: id ?? null,
									source: "button",
								});
								terminalRef.current?.scrollToBottom();
							}}
						/>
					</>
				) : archivedCloud ? (
					<CloudWorkspaceProvisioningState
						cloud={archivedCloud}
						unreachable={false}
						onRetry={retrySandbox}
					/>
				) : cloud && !host ? (
					<CloudWorkspaceProvisioningState
						cloud={cloud}
						unreachable={sandboxUnreachable}
						onRetry={retrySandbox}
					/>
				) : isResolving ||
					((!terminalsReady ||
						(wakeSettling && rows.length === 0) ||
						!tabsHydrated ||
						(cloud && terminalsFailed && rows.length === 0)) &&
						host) ? (
					<Centered>
						<ActivityIndicator />
						{wakingFromIdle ? (
							<Text className="text-muted-foreground mt-4 max-w-[280px] text-center text-[13px] leading-relaxed">
								{wakingMessage}
							</Text>
						) : null}
					</Centered>
				) : !host ? (
					<WorkspacePlaceholder
						body={t({
							message:
								"It will reconnect on its own once the machine is back. Pull to check again.",
						})}
						icon={CloudOff}
						onRefresh={onRefresh}
						refreshing={refreshing}
						title={t({
							message: "This workspace's host is offline",
						})}
					/>
				) : (
					<WorkspacePlaceholder
						action={
							<Pressable
								accessibilityRole="button"
								className="bg-secondary h-[38px] flex-row items-center justify-center gap-1.5 rounded-md px-5 active:opacity-80"
								onPress={openAddMenu}
							>
								<Icon as={Plus} className="text-foreground size-4" />
								<Text className="font-medium text-[15px]">
									<Trans>Start a session</Trans>
								</Text>
							</Pressable>
						}
						body={t({
							message:
								"Start an agent or a terminal to begin working in this workspace.",
						})}
						icon={SquareTerminal}
						onRefresh={onRefresh}
						refreshing={refreshing}
						title={t({
							message: "No sessions yet",
						})}
					/>
				)}
			</View>

			{showComposer && !voiceActive ? (
				<TerminalComposer
					workspaceId={id}
					allowAttachments={activeRow?.agentId != null}
					slashCommands={slashCommands}
					quickKeysAction={
						chatShown || blankChat ? undefined : pullRequestAction
					}
					onQuickKeysActionPress={openPullRequests}
					attachmentTarget={attachmentTarget}
					onActiveChange={setComposerActive}
					onHeightChange={setComposerHeight}
					onCopySelection={() => terminalRef.current?.copySelection()}
					onQuickKey={handleQuickKey}
					onSubmit={handleSubmit}
					ref={composerRef}
					selectActive={select.active}
					selectHasSelection={select.hasSelection}
					hideQuickKeys={
						chatShown ||
						blankChat ||
						(typingInTerminal !== null && typingInTerminal === activeTerminalId)
					}
					sendsAttachments={chatShown}
					canStop={activeIsChat && chatRunning}
					onStop={stopChat}
				/>
			) : null}
			<ToolbarAnchor ref={shareAnchorRef} />
		</View>
	);
}

function Centered({ children }: { children: React.ReactNode }) {
	return <View className="flex-1 items-center justify-center">{children}</View>;
}
