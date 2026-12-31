import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { emptySnapshot, type SessionSnapshot } from "@superset/chat/core";
import type { ReactNode } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { StoredChat } from "../../hooks/useStoredChatSnapshot";

Object.assign(globalThis, { __DEV__: false });
registerDom();
afterAll(unregisterDom);

const WORKSPACE = "@/screens/(authenticated)/workspace/[id]";
const VIEW = `${WORKSPACE}/components/ChatSessionView`;
const Nothing = () => null;
const ignore = () => {};

let stored: StoredChat;
let list: { onStartReached: () => void };

mockNative({
	"expo-crypto": { randomUUID: () => crypto.randomUUID() },
	"@/components/ai-elements/conversation": {
		Conversation: ({
			ListHeaderComponent,
			...props
		}: {
			ListHeaderComponent: ReactNode;
			onStartReached: () => void;
		}) => {
			list = props;
			return ListHeaderComponent;
		},
	},
	"@/lib/chat": {
		createChatSessionClient: () => null,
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
	[`${VIEW}/components/DockRow`]: { DockRow: Nothing },
	[`${VIEW}/components/ScrollToBottom`]: { ScrollToBottom: Nothing },
	[`${VIEW}/components/StickToBottom`]: { StickToBottom: Nothing },
});
const { act, cleanup, fireEvent, render } = await import(
	"@testing-library/react"
);
const { ChatSessionView } = await import("./ChatSessionView");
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

/** The chat of a cloud box that has no address yet. */
const chatOfStartingBox = () => (
	<ChatSessionView
		cloud
		hostReady={false}
		hostUrl={null}
		holdPendingPrompts={false}
		host={{ organizationId: "o1", machineId: "b1" }}
		onOpenSession={() => {}}
		onPendingPromptsSent={() => {}}
		pendingPrompts={[]}
		sessionId="s1"
		workspaceId="w1"
	/>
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
