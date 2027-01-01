import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import type { UserContent } from "@superset/chat/protocol";
import { usePendingPrompts } from "@superset/chat/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { create } from "zustand";
import type { WorkspaceHostResult } from "@/hooks/useWorkspaceHost";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { StoredChat } from "../hooks/useStoredChatSnapshot";
import type { ChatPane } from "./components/ChatPane";

Object.assign(globalThis, { __DEV__: false });
registerDom();
afterAll(unregisterDom);

const AUTHENTICATED = "@/screens/(authenticated)";
const WORKSPACE = `${AUTHENTICATED}/workspace/[id]`;
const SCREEN = `${WORKSPACE}/WorkspaceScreen`;
const Nothing = () => null;
const ignore = () => {};

const STORED_CHAT = "stored chat";
const HOST = { organizationId: "org-1", machineId: "ws-1", name: "Cloud" };
const CLOUD = { id: "ws-1", organizationId: "org-1", status: "asleep" };
const NO_SESSIONS = new Map();
const STORED_CHATS = new Set(["chat-1", "chat-2"]);
const LAUNCH_DESCRIPTIONS = new Map();

const useParams = create(() => ({ id: "ws-1", tab: "chat-1" }));
const navigation = { setParams: useParams.setState };
const router = { back: ignore, push: ignore, canGoBack: () => true };

/** What the workspace's box, the stored copy and the open chat report now. */
const useWorld = create(() => ({
	host: {} as WorkspaceHostResult,
	stored: {} as StoredChat,
	chatReady: false,
}));

let pane: ComponentProps<typeof ChatPane>;
let sent: string[];

const textOf = (content: UserContent[]) =>
	content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("");

const hidden = (base: string, names: string[]) =>
	Object.fromEntries(
		names.map((name) => [`${base}/${name}`, { [name]: Nothing }]),
	);

mockNative({
	"react-native-safe-area-context": {
		useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
	},
	"@react-native-async-storage/async-storage": {
		default: {
			getItem: async () => null,
			setItem: async () => {},
			removeItem: async () => {},
		},
	},
	"expo-router": {
		Stack: { Screen: Nothing },
		useFocusEffect: ignore,
		useLocalSearchParams: () => useParams(),
		useNavigation: () => navigation,
		useRouter: () => router,
	},
	"@superset/alert-prompt": { prompt: async () => null },
	"@superset/title-press": { pressableTitle: ignore, TitlePress: Nothing },
	"@/components/ui/button": { Button: Nothing },
	"@/components/ui/icon": { Icon: Nothing },
	"@/hooks/useArchivedCloudWorkspaces": {
		useArchivedCloudWorkspaces: () => ({ workspaces: [] }),
	},
	"@/hooks/useCloudWorkspaces": await import(
		"@/hooks/useCloudWorkspaces/stores/pendingCloudCreatesStore"
	),
	"@/hooks/useHostWorkspaces": { getHostWorkspacesQueryPrefix: () => [] },
	"@/hooks/useWorkspaceHost": { useWorkspaceHost: () => useWorld().host },
	"@/lib/attachments/upload": {
		awaitAttachmentUploads: ignore,
		setDraftAttachmentHome: ignore,
		toAttachmentFiles: ignore,
	},
	"@/lib/auth/client": {
		authClient: {},
		useSession: () => ({ data: null }),
	},
	"@/lib/env": { env: { EXPO_PUBLIC_WEB_URL: "https://app.test" } },
	"@/lib/host-service/client": {
		getHostServiceClientByUrl: () => ({}),
		hostServiceUrl: () => "https://box.test",
	},
	"@/lib/posthog": { posthog: { capture: ignore } },
	"@/lib/sandbox-access": { sandboxHostUrlFor: () => null },
	"@/lib/trpc/client": { apiClient: {} },
	...hidden(`${AUTHENTICATED}/components`, ["HeaderNotice"]),
	[`${AUTHENTICATED}/components/ToolbarAnchor`]: {
		anchorOf: ignore,
		ToolbarAnchor: Nothing,
	},
	[`${AUTHENTICATED}/(home)/home/hooks/useHostTerminals`]: {
		getHostTerminalsQueryKey: () => ["terminals"],
		useHostTerminals: () => ({
			terminalsByWorkspace: NO_SESSIONS,
			isReady: false,
			isError: false,
		}),
	},
	[`${AUTHENTICATED}/hooks/useAcpChatEnabled`]: {
		useResolveAcpChatEnabled: () => async () => true,
	},
	[`${AUTHENTICATED}/hooks/useAgentLaunchPreferences`]: {
		agentLaunchPresetId: ignore,
		currentAgentLaunchPreferences: ignore,
		resolveAgentLaunchPreferences: ignore,
		useAgentLaunchDescriptions: () => LAUNCH_DESCRIPTIONS,
	},
	[`${AUTHENTICATED}/hooks/useCreateCloudWorkspace`]: {
		useCreateCloudWorkspace: () => ({}),
	},
	[`${AUTHENTICATED}/hooks/useCreateTerminalWorkspace`]: {
		useCreateTerminalWorkspace: () => ({}),
	},
	[`${AUTHENTICATED}/hooks/useHostAgentConfigs`]: {
		useHostAgentConfigs: () => ({}),
	},
	[`${AUTHENTICATED}/hooks/useSlashCommands`]: { useSlashCommands: () => [] },
	...hidden(`${WORKSPACE}/components`, [
		"CloudWorkspaceProvisioningState",
		"ScrollToBottomButton",
		"TerminalComposer",
		"TerminalWebView",
		"WorkspaceWaitState",
	]),
	...hidden(`${SCREEN}/components`, [
		"BoxOutOfMemoryBanner",
		"CloudWorkspaceRefusedState",
		"StoredChatView",
		"WorkspaceCreateFailedState",
		"WorkspaceCreatingState",
		"WorkspaceDrawerButton",
		"WorkspaceHeaderToolbar",
		"WorkspacePlaceholder",
	]),
	[`${SCREEN}/components/ChatPane`]: {
		ChatPane: (props: typeof pane) => {
			pane = props;
			usePendingPrompts({
				held: false,
				onSent: props.onPendingPromptsSent,
				prompts: props.pendingPrompts,
				ready: useWorld().chatReady,
				sendPrompt: (content) => sent.push(textOf(content)),
			});
			return <p>{props.sessionId}</p>;
		},
	},
	[`${WORKSPACE}/hooks/useChatComposerSettings`]: {
		useChatComposerSettings: () => ({ launchOptions: [] }),
	},
	[`${WORKSPACE}/hooks/useChatTimingLog`]: {
		useScreenCommitLog: ignore,
		useStateChangeLog: ignore,
	},
	[`${WORKSPACE}/hooks/useHostCompatibility`]: {
		useHostCompatibility: () => ({ incompatible: false, startedAt: null }),
	},
	[`${WORKSPACE}/hooks/useLaunchSession`]: {
		returnFailedLaunch: ignore,
		useLaunchSession: () => ({ launch: async () => null }),
	},
	[`${WORKSPACE}/hooks/usePullRequestDiffstat`]: {
		usePullRequestDiffstat: () => null,
	},
	[`${WORKSPACE}/hooks/usePullRequestIconUri`]: {
		usePullRequestIconUri: () => null,
	},
	[`${WORKSPACE}/hooks/useStoredChatSnapshot`]: {
		useStoredChatSnapshot: () => useWorld().stored,
	},
	[`${WORKSPACE}/hooks/useStoredChats`]: { useStoredChats: () => STORED_CHATS },
	[`${WORKSPACE}/hooks/useWorkspaceHeaderActions`]: {
		useWorkspaceHeaderActions: () => ({}),
	},
	[`${WORKSPACE}/hooks/useWorkspacePullRequest`]: {
		useWorkspacePullRequests: () => [],
	},
	[`${WORKSPACE}/utils/pullRequest`]: {
		PULL_REQUEST_SYMBOL: {},
		pullRequestStatus: ignore,
	},
	[`${WORKSPACE}/utils/startAgentChat`]: {
		startAgentChat: ignore,
		startStoredLaunch: ignore,
	},
});
const { act, cleanup, render } = await import("@testing-library/react");
const { WorkspaceScreen } = await import("./WorkspaceScreen");
const { usePendingPromptsStore } = await import(
	"../stores/pendingPromptsStore"
);

const AWAKE = {
	workspace: null,
	host: HOST,
	cloud: CLOUD,
	sandboxUnreachable: false,
	sandboxWaking: false,
	sandboxRefusal: null,
	sandboxWakeFailed: false,
	retrySandbox: ignore,
	sandboxRetrying: false,
	isResolving: false,
	hostUnchecked: false,
} as unknown as WorkspaceHostResult;
const NO_STORED_COPY = { isChat: true, snapshot: null } as StoredChat;

let queryClient: QueryClient;
beforeEach(() => {
	queryClient = new QueryClient();
	queryClient.setQueryData(["billing-mode"], "none");
	sent = [];
	useParams.setState({ id: "ws-1", tab: "chat-1" });
	usePendingPromptsStore.setState({ bySession: {} });
	useWorld.setState({ host: AWAKE, stored: NO_STORED_COPY, chatReady: false });
});
afterEach(cleanup);

async function openScreen() {
	const view = render(
		<QueryClientProvider client={queryClient}>
			<WorkspaceScreen />
		</QueryClientProvider>,
	);
	await act(async () => {});
	return view;
}

const say = (text: string): UserContent[] => [{ type: "text", text }];

test("prompts queued before and while a resumed chat opens go to its replacement once", async () => {
	const listed = Promise.withResolvers<void>();
	queryClient.invalidateQueries = () => listed.promise;
	const view = await openScreen();
	act(() => pane.onQueuePrompt(say("before")));
	let opened = false;
	act(() => {
		void pane.onReplaced("chat-2").then(() => {
			opened = true;
		});
	});
	act(() => pane.onQueuePrompt(say("while it opens")));
	expect(opened).toBe(false);

	await act(async () => listed.resolve());
	expect(opened).toBe(true);
	expect(view.queryByText("chat-2")).not.toBeNull();
	act(() => useWorld.setState({ chatReady: true }));
	expect(sent).toEqual(["before", "while it opens"]);
	expect(usePendingPromptsStore.getState().bySession).toEqual({});
});
