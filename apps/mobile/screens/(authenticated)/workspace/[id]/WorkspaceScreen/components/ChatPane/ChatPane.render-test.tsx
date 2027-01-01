import { afterAll, afterEach, expect, test } from "bun:test";
import type {
	SessionClient,
	SessionSubscribeOptions,
} from "@superset/chat/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const SCREEN = "@/screens/(authenticated)/workspace/[id]";

let checks = 0;
let answer: Promise<unknown>;
let stream: SessionSubscribeOptions;
let held: boolean | undefined;

mockNative({
	"expo-crypto": { randomUUID: () => "id" },
	"@/lib/errors": { errorCopy: String },
	"@/lib/chat": {
		getChatTransport: () => ({
			getSession: () => {
				checks += 1;
				return answer;
			},
		}),
		createChatSessionClient: () =>
			({
				sessionId: "chat-1",
				getSession: async () => ({ session: null, cursor: null }),
				getOutline: async () => ({
					ok: true,
					outline: { session: null, turns: [], items: [], cursor: null },
				}),
				subscribe: (options: SessionSubscribeOptions) => {
					stream = options;
					return { close: () => {} };
				},
				close: () => {},
			}) as unknown as SessionClient,
	},
	[`${SCREEN}/components/ChatSessionView`]: {
		ChatSessionView: (props: { holdPendingPrompts: boolean }) => {
			held = props.holdPendingPrompts;
			return null;
		},
	},
});
const { act, cleanup, render, waitFor } = await import(
	"@testing-library/react"
);
const { ChatPane } = await import("./ChatPane");
afterEach(cleanup);

test("a stream that opens again after a drop asks the host about the chat again", async () => {
	answer = Promise.resolve({
		live: true,
		session: { harness: "claude", harnessSessionId: "h1" },
	});
	render(
		<QueryClientProvider client={new QueryClient()}>
			<ChatPane
				cloud={false}
				host={{ organizationId: "org", machineId: "mac" }}
				hostUrl="https://relay.test/hosts/a"
				onOpenSession={() => {}}
				onPendingPromptsSent={() => {}}
				onQueuePrompt={() => {}}
				onReplaced={() => {}}
				onStartNew={() => {}}
				pendingPrompts={[]}
				sessionId="chat-1"
				workspaceId="ws-1"
			/>
		</QueryClientProvider>,
	);
	await waitFor(() => expect(stream).toBeDefined());
	act(() => stream.onStatusChange?.("open"));
	await waitFor(() => expect(held).toBe(false));
	expect(checks).toBe(1);

	answer = new Promise(() => {});
	act(() => stream.onStatusChange?.("closed"));
	expect(held).toBe(false);
	act(() => stream.onStatusChange?.("open"));
	await waitFor(() => expect(checks).toBe(2));
	expect(held).toBe(true);
});
