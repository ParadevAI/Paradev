import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { emptySnapshot } from "@superset/chat/core";
import type { Item, UserContent } from "@superset/chat/protocol";
import { usePendingPrompts } from "@superset/chat/react";
import { i18n } from "@superset/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { create } from "zustand";
import type { PromptInputAttachmentItem } from "@/components/ai-elements/prompt-input";
import type { WorkspaceHostResult } from "@/hooks/useWorkspaceHost";
import type { BillingRefusal } from "@/lib/errors";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { CloudWorkspaceProvisioningState } from "../components/CloudWorkspaceProvisioningState";
import type { TerminalComposer } from "../components/TerminalComposer";
import type { StoredChat } from "../hooks/useStoredChatSnapshot";
import type { ChatPane } from "./components/ChatPane";
import type { StoredChatView } from "./components/StoredChatView";

Object.assign(globalThis, { __DEV__: false });
registerDom();
afterAll(unregisterDom);

const AUTHENTICATED = "@/screens/(authenticated)";
const WORKSPACE = `${AUTHENTICATED}/workspace/[id]`;
const SCREEN = `${WORKSPACE}/WorkspaceScreen`;
const Nothing = () => null;
const ignore = () => {};

const COMPOSER = "composer";
const STORED_CHAT = "stored chat";
const MEMORY_BANNER = "memory banner";
const HOST = { organizationId: "org-1", machineId: "ws-1", name: "Cloud" };
const CLOUD = { id: "ws-1", organizationId: "org-1", status: "asleep" };
const NO_SESSIONS = new Map();
const STORED_CHATS = new Set(["chat-1", "chat-2"]);
const LAUNCH_DESCRIPTIONS = new Map();

const useParams = create<{ id: string; tab: string; fresh?: string }>(() => ({
	id: "ws-1",
	tab: "chat-1",
}));
const navigation = { setParams: useParams.setState };
const router = { back: ignore, push: ignore, canGoBack: () => true };

/** What the workspace's box, the stored copy and the open chat report now. */
const useWorld = create(() => ({
	host: {} as WorkspaceHostResult,
	stored: {} as StoredChat,
	chatReady: false,
	incompatible: false,
}));

let pane: ComponentProps<typeof ChatPane>;
let composer: ComponentProps<typeof TerminalComposer>;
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
		"ScrollToBottomButton",
		"TerminalWebView",
		"WorkspaceWaitState",
	]),
	[`${WORKSPACE}/components/CloudWorkspaceProvisioningState`]: {
		CloudWorkspaceProvisioningState: ({
			cloud,
			unreachable,
			wakeFailed,
		}: ComponentProps<typeof CloudWorkspaceProvisioningState>) => (
			<p>{`box ${cloud.status}${unreachable || wakeFailed ? " failed" : ""}`}</p>
		),
	},
	[`${WORKSPACE}/components/TerminalComposer`]: {
		TerminalComposer: (props: typeof composer) => {
			composer = props;
			return <p>{COMPOSER}</p>;
		},
	},
	[`${SCREEN}/components/BoxOutOfMemoryBanner`]: {
		BoxOutOfMemoryBanner: () => <p>{MEMORY_BANNER}</p>,
	},
	...hidden(`${SCREEN}/components`, [
		"WorkspaceCreateFailedState",
		"WorkspaceCreatingState",
		"WorkspaceDrawerButton",
		"WorkspaceHeaderToolbar",
	]),
	[`${SCREEN}/components/WorkspacePlaceholder`]: {
		WorkspacePlaceholder: ({ title }: { title: string }) => <p>{title}</p>,
	},
	[`${SCREEN}/components/CloudWorkspaceRefusedState`]: {
		CloudWorkspaceRefusedState: ({ title }: { title: string }) => (
			<p>{title}</p>
		),
	},
	[`${SCREEN}/components/StoredChatView`]: {
		StoredChatView: ({
			snapshot,
			notice,
			pendingPrompts,
		}: ComponentProps<typeof StoredChatView>) => (
			<section aria-label={STORED_CHAT}>
				<p>{`${snapshot.items.size} stored`}</p>
				{pendingPrompts.map((prompt) => (
					<p key={textOf(prompt)}>{textOf(prompt)}</p>
				))}
				{notice ? (
					<button
						type="button"
						disabled={notice.retrying}
						onClick={notice.onRetry}
					>
						{notice.message}
					</button>
				) : null}
			</section>
		),
	},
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
		useHostCompatibility: () => ({
			incompatible: useWorld().incompatible,
			startedAt: null,
		}),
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
i18n.loadAndActivate({ locale: "en", messages: {} });
const { act, cleanup, fireEvent, render } = await import(
	"@testing-library/react"
);
const { WorkspaceScreen } = await import("./WorkspaceScreen");
const { useBoxPressureStore } = await import("@/hooks/useBoxPressure");
const { useLastSessionTabStore } = await import(
	"@/screens/(authenticated)/stores/lastSessionTabStore"
);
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
const REFUSAL = { title: "Cloud usage limit", message: "" } as BillingRefusal;
const ADDRESS_PENDING = { ...AWAKE, host: null, isResolving: true };
const ADDRESS_FAILED = { ...ADDRESS_PENDING, sandboxUnreachable: true };
const WAKE_FAILED = { ...AWAKE, sandboxWaking: true, sandboxWakeFailed: true };
const STORED_ROWS = {
	isChat: true,
	snapshot: {
		...emptySnapshot(),
		items: new Map([["m1", { turnId: "t1", item: { id: "m1" } as Item }]]),
	},
} as StoredChat;
const NO_STORED_COPY = { isChat: true, snapshot: null } as StoredChat;

let queryClient: QueryClient;
beforeEach(() => {
	queryClient = new QueryClient();
	queryClient.setQueryData(["billing-mode"], "none");
	sent = [];
	useParams.setState({ id: "ws-1", tab: "chat-1", fresh: undefined });
	usePendingPromptsStore.setState({ bySession: {} });
	useLastSessionTabStore.setState({
		tabByWorkspace: {},
		kindByWorkspace: {},
		launchByWorkspace: {},
	});
	useWorld.setState({
		host: AWAKE,
		stored: NO_STORED_COPY,
		chatReady: false,
		incompatible: false,
	});
	useBoxPressureStore.setState({ resizing: {} });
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

test("a cloud chat shows its stored rows while its box has no address, and sends what was typed once when the live chat opens", async () => {
	useWorld.setState({ host: ADDRESS_PENDING, stored: STORED_ROWS });
	const view = await openScreen();
	expect(view.queryByText("1 stored")).not.toBeNull();
	expect(view.queryByText("Couldn't reach workspace")).toBeNull();

	await act(async () => composer.onSubmit("first"));
	await act(async () => composer.onSubmit("second"));
	expect(view.queryByText("first")).not.toBeNull();
	expect(view.queryByText("second")).not.toBeNull();

	act(() => useWorld.setState({ host: AWAKE }));
	expect(view.queryByLabelText(STORED_CHAT)).toBeNull();
	expect(view.queryByText("chat-1")).not.toBeNull();
	expect(sent).toEqual([]);
	act(() => useWorld.setState({ chatReady: true }));
	act(() => useWorld.setState({ host: { ...AWAKE } }));
	expect(sent).toEqual(["first", "second"]);
});

test("an attachment typed before the box has an address is refused and nothing is queued", async () => {
	useWorld.setState({ host: ADDRESS_PENDING, stored: STORED_ROWS });
	await openScreen();
	const file = { id: "f1" } as PromptInputAttachmentItem;
	await expect(composer.onSubmit("look", [file])).rejects.toThrow(
		"Attachments can't be sent until the chat is ready.",
	);
	expect(usePendingPromptsStore.getState().bySession).toEqual({});
});

test("saving an edit before the chat is open asks to wait", async () => {
	useWorld.setState({ host: ADDRESS_PENDING, stored: STORED_ROWS });
	await openScreen();
	await expect(composer.onSaveEdit?.()).rejects.toThrow(
		"Wait until the chat has loaded.",
	);
});

test("the unreachable notice appears only when the address fails, and a prompt still waits", async () => {
	useWorld.setState({ host: ADDRESS_PENDING, stored: STORED_ROWS });
	const view = await openScreen();
	expect(view.queryByText("Couldn't reach workspace")).toBeNull();

	act(() => useWorld.setState({ host: ADDRESS_FAILED }));
	expect(view.queryByText("1 stored")).not.toBeNull();
	expect(view.queryByText("Couldn't reach workspace")).not.toBeNull();
	await act(async () => composer.onSubmit("later"));
	expect(view.queryByText("later")).not.toBeNull();
});

test.each([
	["no stored copy", NO_STORED_COPY],
	["a stored copy that still loads", { ...NO_STORED_COPY, loading: true }],
])("a pending address with %s keeps the wait state", async (_name, stored) => {
	useWorld.setState({ host: ADDRESS_PENDING, stored });
	const view = await openScreen();
	expect(view.queryByText("box asleep")).not.toBeNull();
	expect(view.queryByText(COMPOSER)).toBeNull();
	expect(view.queryByLabelText(STORED_CHAT)).toBeNull();
});

const ended = (status: string) =>
	({
		...AWAKE,
		host: null,
		cloud: { ...CLOUD, status },
	}) as unknown as WorkspaceHostResult;

test.each([
	["an archived box", ended("archived"), STORED_ROWS, "box archived"],
	["a failed box", ended("failed"), STORED_ROWS, "box failed"],
	[
		"a terminal",
		ADDRESS_PENDING,
		{ ...STORED_ROWS, isChat: false },
		"box asleep",
	],
	[
		"a refused box",
		{ ...ADDRESS_PENDING, sandboxRefusal: REFUSAL },
		STORED_ROWS,
		REFUSAL.title,
	],
])("%s keeps its own view over stored rows", async (_name, host, stored, shown) => {
	useWorld.setState({ host, stored });
	const view = await openScreen();
	expect(view.queryByText(shown)).not.toBeNull();
	expect(view.queryByLabelText(STORED_CHAT)).toBeNull();
	expect(view.queryByText(COMPOSER)).toBeNull();
});

test("a chat that is being launched keeps its launch view over stored rows", async () => {
	useParams.setState({ fresh: "chat-1" });
	useWorld.setState({ host: ADDRESS_PENDING, stored: STORED_ROWS });
	const view = await openScreen();
	expect(view.queryByText("0 stored")).not.toBeNull();
});

test("a chat on a person's own machine shows no stored rows while its host is away", async () => {
	useWorld.setState({
		host: { ...AWAKE, host: null, cloud: null },
		stored: STORED_ROWS,
	});
	const view = await openScreen();
	expect(view.queryByLabelText(STORED_CHAT)).toBeNull();
	expect(view.queryByText(COMPOSER)).toBeNull();
});

test("a failed wake keeps the stored rows under its notice, and a retry that succeeds sends what was typed once", async () => {
	let retries = 0;
	useWorld.setState({
		host: { ...WAKE_FAILED, retrySandbox: () => retries++ },
		stored: STORED_ROWS,
	});
	const view = await openScreen();
	expect(view.queryByText("1 stored")).not.toBeNull();
	expect(view.queryByText(MEMORY_BANNER)).not.toBeNull();
	await act(async () => composer.onSubmit("after the wake"));
	expect(view.queryByText("after the wake")).not.toBeNull();

	fireEvent.click(view.getByText("Couldn't reach workspace"));
	expect(retries).toBe(1);
	act(() => useWorld.setState({ host: AWAKE, chatReady: true }));
	expect(view.queryByLabelText(STORED_CHAT)).toBeNull();
	expect(view.queryByText("chat-1")).not.toBeNull();
	expect(sent).toEqual(["after the wake"]);
});

test("a failed wake does not take the screen while the stored copy still loads", async () => {
	const stored = { ...NO_STORED_COPY, loading: true };
	useWorld.setState({ host: WAKE_FAILED, stored });
	const view = await openScreen();
	expect(view.queryByText("Couldn't reach workspace")).not.toBeNull();
	expect(view.queryByText("box asleep failed")).toBeNull();
});

test("a wake that fails while the box resizes says nothing over the stored rows", async () => {
	useBoxPressureStore.getState().beginResize("ws-1");
	useWorld.setState({ host: WAKE_FAILED, stored: STORED_ROWS });
	const view = await openScreen();
	expect(view.queryByText("1 stored")).not.toBeNull();
	expect(view.queryByText("Couldn't reach workspace")).toBeNull();
});

test.each([
	["an open chat with no stored rows", NO_STORED_COPY],
	["a terminal", { ...STORED_ROWS, isChat: false }],
])("a failed wake takes the screen for %s", async (_name, stored) => {
	useWorld.setState({ host: WAKE_FAILED, stored });
	const view = await openScreen();
	expect(view.queryByText("box asleep failed")).not.toBeNull();
	expect(view.queryByText(COMPOSER)).toBeNull();
});

test("a host that needs an update keeps its own view after a failed wake", async () => {
	useWorld.setState({
		host: WAKE_FAILED,
		stored: STORED_ROWS,
		incompatible: true,
	});
	const view = await openScreen();
	expect(view.queryByText("This host needs an update")).not.toBeNull();
	expect(view.queryByLabelText(STORED_CHAT)).toBeNull();
	expect(view.queryByText(COMPOSER)).toBeNull();
});
