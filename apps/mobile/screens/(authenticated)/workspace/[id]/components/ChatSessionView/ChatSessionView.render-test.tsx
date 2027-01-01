import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { SessionClient } from "@superset/chat/client";
import type {
	ApprovalRequest,
	SessionState,
	UserMessage,
} from "@superset/chat/protocol";
import { useChatSession } from "@superset/chat/react";
import { createRef, Fragment, type ReactNode, type Ref } from "react";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { ChatTranscriptRow } from "../ChatTranscriptRow";
import type { ChatSessionViewHandle } from "./ChatSessionView";

Object.assign(globalThis, { __DEV__: false });
registerDom();
afterAll(unregisterDom);

const WORKSPACE = "@/screens/(authenticated)/workspace/[id]";
const VIEW = `${WORKSPACE}/components/ChatSessionView`;
const ALLOW = "Allow";
const RUNNING_TASKS = "Running";
const Nothing = () => null;
const ignore = () => {};

mockNative({
	"expo-crypto": { randomUUID: () => "id" },
	"@/components/ai-elements/conversation": {
		Conversation: ({
			data,
			renderItem,
		}: {
			data: readonly unknown[];
			renderItem: (row: { item: unknown; index: number }) => ReactNode;
		}) =>
			data.map((item, index) => (
				<Fragment key={String(index)}>{renderItem({ item, index })}</Fragment>
			)),
	},
	"@/lib/chat": { getChatTransport: () => null },
	"@/lib/action-sheet": { showActionSheet: ignore },
	"@/lib/layout": { useColumnInset: () => 16 },
	"@/screens/(authenticated)/hooks/useChatSendMode": {
		useChatSendMode: () => "queue",
	},
	"@/screens/(authenticated)/pages/hooks/usePages": {
		useWorkspacePagesQuery: () => ({ items: [], refetch: async () => {} }),
	},
	[`${WORKSPACE}/hooks/useStoredChatSnapshot`]: {
		useStoredChatSnapshot: () => ({ snapshot: null }),
	},
	[`${WORKSPACE}/hooks/useChatRecovery`]: { useChatRecovery: () => ({}) },
	[`${WORKSPACE}/hooks/useChatTimingLog`]: {
		useListTimingLog: () => ignore,
		useRowsDrawnLog: () => ignore,
		useStateChangeLog: ignore,
		useTranscriptCommitLog: ignore,
	},
	[`${WORKSPACE}/utils/pullRequest`]: { PULL_REQUEST_STATUS: {} },
	[`${WORKSPACE}/components/ChatTranscriptRow`]: {
		ChatTranscriptRow: ({
			row,
			onRespond,
		}: Parameters<typeof ChatTranscriptRow>[0]) =>
			onRespond && row.kind === "item" && row.item.id === APPROVAL.id ? (
				<button
					type="button"
					onClick={() => void onRespond(APPROVAL.id, { type: "allow" })}
				>
					{ALLOW}
				</button>
			) : null,
	},
	[`${WORKSPACE}/components/WorkspaceWaitState`]: {
		WorkspaceWaitState: Nothing,
	},
	[`${VIEW}/components/ChatRecovery`]: { ChatRecovery: Nothing },
	[`${VIEW}/components/DockChip`]: {
		DockChip: ({ label }: { label: string }) => <p>{label}</p>,
	},
	[`${VIEW}/components/DockRow`]: {
		DockRow: ({ children }: { children: ReactNode }) => children,
	},
	[`${VIEW}/components/LiveChangesPill`]: { LiveChangesPill: Nothing },
	[`${VIEW}/components/RevealEditedMessage`]: { RevealEditedMessage: Nothing },
	[`${VIEW}/components/RunningTasksChip`]: {
		RunningTasksChip: () => <p>{RUNNING_TASKS}</p>,
	},
	[`${VIEW}/components/ScrollToBottom`]: { ScrollToBottom: Nothing },
	[`${VIEW}/components/StickToBottom`]: { StickToBottom: Nothing },
	[`${VIEW}/hooks/useLiveChanges`]: { useLiveChanges: () => null },
});
const { act, cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { ChatSessionView } = await import("./ChatSessionView");
const { useActiveChatStore } = await import("../../stores/activeChatStore");
const { useMessageEditStore } = await import("../../stores/messageEditStore");

const MESSAGE: UserMessage = {
	id: "u1",
	kind: "user_message",
	startedAtMs: 1,
	content: [{ type: "text", text: "Fix the build" }],
};
const QUEUED: UserMessage = { ...MESSAGE, id: "u2", queued: true };
const APPROVAL = {
	id: "a1",
	kind: "approval_request",
	status: "pending",
	title: "Run ls",
	startedAtMs: 2,
} as unknown as ApprovalRequest;
const RUNNING = {
	status: "running",
	harness: "claude",
	queueControls: true,
	backgroundTasks: [
		{ id: "b1", kind: "process", name: "dev", startedAtMs: 1, canStop: true },
	],
} as SessionState;

const cancelTurn = mock(async () => {});
const respondToApproval = mock(async () => {});
let boxAnswers: Promise<unknown>;

function clientOf(sessionId: string): SessionClient {
	return {
		sessionId,
		getSession: async () => {
			await boxAnswers;
			return { session: null, cursor: null };
		},
		getOutline: async () => ({
			ok: true,
			outline: {
				session: RUNNING,
				turns: [{ id: "t1", status: "running", startedAtMs: 1 }],
				items: [MESSAGE, QUEUED, APPROVAL].map((item) => ({
					item,
					turnId: "t1",
				})),
				cursor: { epoch: "e1", seq: 3 },
			},
		}),
		subscribe: () => ({ close: ignore }),
		cancelTurn,
		respondToApproval,
	} as unknown as SessionClient;
}

beforeEach(() => {
	boxAnswers = Promise.resolve();
	cancelTurn.mockClear();
	respondToApproval.mockClear();
});
afterEach(cleanup);

function Chat({
	client,
	handle,
}: {
	client: SessionClient;
	handle?: Ref<ChatSessionViewHandle>;
}) {
	return (
		<ChatSessionView
			chat={useChatSession({ client })}
			cloud
			holdPendingPrompts={false}
			host={{ organizationId: "o1", machineId: "b1" }}
			hostUrl="https://box.test"
			onOpenSession={ignore}
			onPendingPromptsSent={ignore}
			pendingPrompts={[]}
			ref={handle}
			sessionId={client.sessionId}
			workspaceId="w1"
		/>
	);
}

const activeChat = (sessionId: string) =>
	useActiveChatStore.getState().bySessionId[sessionId];

/** Leaves a loaded chat with a running turn, then opens it again before the box answers. */
async function reopen(sessionId: string, handle?: Ref<ChatSessionViewHandle>) {
	const first = render(<Chat client={clientOf(sessionId)} />);
	await waitFor(() => expect(activeChat(sessionId)?.queued).toHaveLength(1));
	first.unmount();
	const box = Promise.withResolvers<void>();
	boxAnswers = box.promise;
	const view = render(<Chat client={clientOf(sessionId)} handle={handle} />);
	await act(async () => {});
	return { view, answer: () => act(async () => box.resolve()) };
}

test("a reopened chat shows its remembered rows and offers no live action until it has loaded", async () => {
	const { view, answer } = await reopen("s1");
	expect(activeChat("s1")?.queued).toHaveLength(1);
	expect(view.queryByText("Queued")).not.toBeNull();
	expect(activeChat("s1")?.running).toBe(false);
	expect(activeChat("s1")?.queueControls).toBe(false);
	expect(view.queryByText(RUNNING_TASKS)).toBeNull();
	expect(view.queryByText(ALLOW)).toBeNull();

	await answer();
	expect(activeChat("s1")?.running).toBe(true);
	expect(activeChat("s1")?.queueControls).toBe(true);
	expect(view.queryByText(RUNNING_TASKS)).not.toBeNull();
	fireEvent.click(view.getByText(ALLOW));
	expect(respondToApproval).toHaveBeenCalledWith("a1", { type: "allow" });
	act(() => activeChat("s1")?.stop());
	expect(cancelTurn).toHaveBeenCalledWith("t1", { pauseQueue: true });
});

test("saving an edit in a reopened chat asks to wait, not to stop a turn that may have ended", async () => {
	useMessageEditStore.getState().start("s2", MESSAGE);
	const handle = createRef<ChatSessionViewHandle>();
	await reopen("s2", handle);

	await expect(handle.current?.saveEdit()).rejects.toThrow(
		"Wait until the chat has loaded.",
	);
	expect(alerts).toEqual([]);
	expect(useMessageEditStore.getState().edits.s2).toBeDefined();
});
