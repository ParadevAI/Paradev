import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type { SessionClient } from "@superset/chat/client";
import { emptySnapshot, type SessionSnapshot } from "@superset/chat/core";
import type {
	ApprovalRequest,
	ToolCall,
	UserMessage,
} from "@superset/chat/protocol";
import { prefetchChatSession, useChatSession } from "@superset/chat/react";
import { createRef, type ReactElement, type ReactNode, type Ref } from "react";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { TextRow } from "../../hooks/useChatTranscript";
import type { StoredChat } from "../../hooks/useStoredChatSnapshot";
import type { ChatSessionViewHandle } from "./ChatSessionView";

Object.assign(globalThis, { __DEV__: false });
registerDom();
afterAll(unregisterDom);

const WORKSPACE = "@/screens/(authenticated)/workspace/[id]";
const VIEW = `${WORKSPACE}/components/ChatSessionView`;
const Nothing = () => null;
const ignore = () => {};

let stored: StoredChat;
let client: SessionClient | null = null;
let changesRun = false;
let list: {
	data: readonly TextRow[];
	onStartReached: () => void;
	renderItem: (row: { item: TextRow; index: number }) => ReactElement<{
		onOpenActivity: (key: string) => void;
		onRespond?: unknown;
	}>;
};

mockNative({
	"expo-crypto": { randomUUID: () => crypto.randomUUID() },
	"@/components/ai-elements/conversation": {
		Conversation: ({
			ListHeaderComponent,
			...props
		}: {
			ListHeaderComponent: ReactNode;
		} & typeof list) => {
			list = props;
			return ListHeaderComponent;
		},
	},
	"@/lib/chat": {
		createChatSessionClient: () => client,
		getChatTransport: () => null,
	},
	"@/lib/action-sheet": { showActionSheet: () => {} },
	"@/lib/layout": { useColumnInset: () => 16 },
	"@/screens/(authenticated)/hooks/useChatSendMode": {
		useChatSendMode: () => "queue",
	},
	"@/screens/(authenticated)/pages/hooks/usePages": {
		useWorkspacePagesQuery: () => ({ items: [], refetch: async () => {} }),
	},
	[`${WORKSPACE}/hooks/useStoredChatSnapshot`]: {
		useStoredChatSnapshot: () => stored,
	},
	[`${WORKSPACE}/hooks/useChatRecovery`]: { useChatRecovery: () => ({}) },
	[`${WORKSPACE}/hooks/useChatOpenTelemetry`]: {
		useChatOpenReport: () => ignore,
		useRowsDrawn: () => ignore,
	},
	[`${WORKSPACE}/hooks/useChatTimingLog`]: {
		useListTimingLog: () => ignore,
		useStateChangeLog: ignore,
		useTranscriptCommitLog: ignore,
	},
	[`${WORKSPACE}/utils/pullRequest`]: { PULL_REQUEST_STATUS: {} },
	[`${WORKSPACE}/components/ChatTranscriptRow`]: { ChatTranscriptRow: Nothing },
	[`${WORKSPACE}/components/WorkspaceWaitState`]: {
		WorkspaceWaitState: ({ label }: { label: string }) => <p>{label}</p>,
	},
	[`${VIEW}/components/ChatRecovery`]: { ChatRecovery: Nothing },
	[`${VIEW}/components/DockChip`]: { DockChip: Nothing },
	[`${VIEW}/components/DockRow`]: {
		DockRow: ({ children }: { children: ReactNode }) => children,
	},
	[`${VIEW}/components/LiveChangesPill`]: { LiveChangesPill: Nothing },
	[`${VIEW}/components/RevealEditedMessage`]: { RevealEditedMessage: Nothing },
	[`${VIEW}/components/RunningTasksChip`]: {
		RunningTasksChip: () => <output />,
	},
	[`${VIEW}/components/ScrollToBottom`]: { ScrollToBottom: Nothing },
	[`${VIEW}/hooks/useLiveChanges`]: {
		useLiveChanges: ({ running }: { running: boolean }) => {
			changesRun = running;
			return null;
		},
	},
	[`${VIEW}/components/StickToBottom`]: { StickToBottom: Nothing },
});
const { act, cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { ChatSessionView } = await import("./ChatSessionView");
const { useChatClient } = await import("../../hooks/useChatClient");
const { useChatActivityStore } = await import("../../stores/chatActivityStore");
const { useActiveChatStore } = await import("../../stores/activeChatStore");
const { useMessageEditStore } = await import("../../stores/messageEditStore");
afterEach(cleanup);

const ROWS: SessionSnapshot = {
	...emptySnapshot(),
	items: new Map([
		[
			"m9",
			{
				turnId: "t1",
				item: { id: "m9", kind: "agent_message", text: "hi", startedAtMs: 9 },
			},
		],
	]),
};

function storedChat(state: Partial<StoredChat>): StoredChat {
	return {
		sessionId: "s1",
		isChat: true,
		snapshot: null,
		truncated: false,
		hasOlder: false,
		loadOlder: async () => true,
		bodies: { request: () => {}, status: "ok", retry: () => {}, read: [] },
		loading: false,
		failed: false,
		retrying: false,
		retry: () => {},
		...state,
	};
}

function ChatOfBox({
	sessionId,
	hostUrl,
	view,
}: {
	sessionId: string;
	hostUrl: string | null;
	view?: Ref<ChatSessionViewHandle>;
}) {
	const host = { organizationId: "o1", machineId: "b1" };
	const client = useChatClient({ sessionId, host, hostUrl });
	return (
		<ChatSessionView
			ref={view}
			chat={useChatSession({ client, sessionId })}
			cloud
			hostReady={hostUrl !== null}
			hostUrl={hostUrl}
			holdPendingPrompts={false}
			host={host}
			onOpenSession={() => {}}
			onPendingPromptsSent={() => {}}
			pendingPrompts={[]}
			sessionId={sessionId}
			workspaceId="w1"
		/>
	);
}

/** The chat of a cloud box that has no address yet. */
const chatOfStartingBox = (view?: Ref<ChatSessionViewHandle>) => (
	<ChatOfBox sessionId="s1" hostUrl={null} view={view} />
);

test("while the box starts, reaching the top loads older pages of the stored chat", async () => {
	const loadOlder = mock(async () => true);
	stored = storedChat({ snapshot: ROWS, hasOlder: true, loadOlder });
	render(chatOfStartingBox());

	await act(async () => list.onStartReached());
	expect(loadOlder).toHaveBeenCalledTimes(1);
});

test("while the box starts, stored messages that failed to load say so and load on a retry", () => {
	const retry = mock();
	stored = storedChat({ failed: true, retry });
	const view = render(chatOfStartingBox());

	expect(view.container.textContent).not.toContain("Loading chat");
	fireEvent.click(view.getByText("Couldn't load earlier messages. Retry"));
	expect(retry).toHaveBeenCalledTimes(1);
});

test("while the box starts, the activity sheet reads tool output from the stored copy and can retry a failed read", () => {
	const step: ToolCall = {
		id: "call",
		kind: "tool_call",
		title: "ls",
		toolKind: "execute",
		toolName: "Bash",
		status: "completed",
		content: [],
		bodyOmitted: true,
		startedAtMs: 1,
		completedAtMs: 2,
	};
	const snapshot: SessionSnapshot = {
		...emptySnapshot(),
		items: new Map([["call", { turnId: "t1", item: step }]]),
	};
	stored = storedChat({ snapshot });
	const view = render(chatOfStartingBox());
	const [item] = list.data;
	if (item?.row.kind !== "activity") throw new Error("no activity row");
	list.renderItem({ item, index: 0 }).props.onOpenActivity(item.row.key);
	expect(useChatActivityStore.getState().bodies).toBe(stored.bodies);

	stored = storedChat({
		snapshot,
		bodies: { ...stored.bodies, status: "failed" },
	});
	view.rerender(chatOfStartingBox());
	expect(useChatActivityStore.getState().bodies?.status).toBe("failed");
});

test("while the box has no address, a saved chat's edit and queue change say to wait and lose no text", async () => {
	const message: UserMessage = {
		id: "u1",
		kind: "user_message",
		startedAtMs: 1,
		content: [{ type: "text", text: "Fix the build" }],
	};
	await prefetchChatSession({
		sessionId: "s1",
		getSession: async () => ({ session: null, cursor: null }),
		getOutline: async () => ({
			ok: true,
			outline: {
				session: { status: "running", harness: "claude" },
				turns: [{ id: "t1", status: "running", startedAtMs: 1 }],
				items: [{ item: message, turnId: "t1" }],
				cursor: { epoch: "e1", seq: 3 },
			},
		}),
	} as unknown as SessionClient);
	useMessageEditStore.getState().start("s1", message);
	stored = storedChat({});
	const ref = createRef<ChatSessionViewHandle>();
	render(chatOfStartingBox(ref));

	await expect(ref.current?.saveEdit()).rejects.toThrow(
		"Wait until the chat has loaded.",
	);
	expect(useMessageEditStore.getState().edits.s1).toBeDefined();

	const chat = useActiveChatStore.getState().bySessionId.s1;
	expect(await chat?.updateQueued(message, "Fix the tests")).toBe(false);
	expect(alerts.at(-1)).toEqual([
		"Couldn't update the queue",
		"Wait until the chat has loaded.",
	]);
});

test("what ran when the chat was saved shows and can be stopped only after the chat loads", async () => {
	const cancelTurn = mock(async () => {});
	const approval: ApprovalRequest = {
		id: "a1",
		kind: "approval_request",
		title: "Run ls",
		options: [],
		status: "pending",
		startedAtMs: 2,
	};
	const running = {
		sessionId: "s2",
		getSession: async () => ({ session: null, cursor: null }),
		getOutline: async () => ({
			ok: true,
			outline: {
				session: {
					status: "running",
					harness: "claude",
					queueControls: true,
					backgroundTasks: [
						{ id: "b1", kind: "process", name: "bun run dev", startedAtMs: 1 },
					],
				},
				turns: [{ id: "t1", status: "running", startedAtMs: 1 }],
				items: [{ item: approval, turnId: "t1" }],
				cursor: { epoch: "e1", seq: 3 },
			},
		}),
		subscribe: () => ({ close: () => {} }),
		cancelTurn,
		close: () => {},
	} as unknown as SessionClient;
	await prefetchChatSession(running);
	stored = storedChat({ sessionId: "s2" });
	const published = () => useActiveChatStore.getState().bySessionId.s2;
	const workingClockRuns = () =>
		list.data.some(
			({ row }) =>
				(row.kind === "working" || row.kind === "activity") &&
				row.working?.live === true,
		);
	const answer = () => {
		const index = list.data.findIndex(
			({ row }) => row.kind === "item" && row.item.id === approval.id,
		);
		const item = list.data[index];
		if (!item) throw new Error("no approval row");
		return list.renderItem({ item, index }).props.onRespond;
	};
	const view = render(<ChatOfBox sessionId="s2" hostUrl={null} />);
	expect(published()).toMatchObject({ running: false, queueControls: false });
	expect(answer()).toBeUndefined();
	expect(view.queryByRole("status")).toBeNull();
	expect(changesRun).toBe(false);
	expect(workingClockRuns()).toBe(false);

	client = running;
	view.rerender(
		<ChatOfBox sessionId="s2" hostUrl="https://relay.test/hosts/b1" />,
	);
	await waitFor(() =>
		expect(published()).toMatchObject({ running: true, queueControls: true }),
	);
	expect(answer()).toBeDefined();
	expect(view.queryByRole("status")).not.toBeNull();
	expect(changesRun).toBe(true);
	published()?.stop();
	expect(cancelTurn).toHaveBeenCalledWith("t1", { pauseQueue: true });
});
