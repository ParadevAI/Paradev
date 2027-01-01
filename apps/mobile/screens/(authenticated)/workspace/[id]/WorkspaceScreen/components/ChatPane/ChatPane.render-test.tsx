import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import type {
	SessionClient,
	SessionSubscribeOptions,
} from "@superset/chat/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { ChatNotice } from "../../../components/ChatNotice";

registerDom();
afterAll(unregisterDom);

const SCREEN = "@/screens/(authenticated)/workspace/[id]";

let checks = 0;
let answer: Promise<unknown>;
let stream: SessionSubscribeOptions;
let held: boolean | undefined;
let notice: ComponentProps<typeof ChatNotice> | undefined;

mockNative({
	"expo-crypto": { randomUUID: () => "id" },
	"@/lib/errors": { errorCopy: String },
	"@/lib/chat": {
		getChatTransport: () => ({
			getSession: ({ sessionId }: { sessionId: string }) => {
				if (sessionId === "chat-2") return Promise.resolve({ live: true });
				checks += 1;
				return answer;
			},
			closeSession: async () => {},
			createSession: async () => ({ sessionId: "chat-2" }),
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
		ChatSessionView: (props: {
			holdPendingPrompts: boolean;
			notice?: ComponentProps<typeof ChatNotice>;
		}) => {
			held = props.holdPendingPrompts;
			notice = props.notice;
			return null;
		},
	},
});
const { act, cleanup, render, waitFor } = await import(
	"@testing-library/react"
);
const { ChatPane } = await import("./ChatPane");
beforeEach(() => {
	checks = 0;
});
afterEach(cleanup);

const renderPane = (onReplaced: (sessionId: string) => Promise<void>) =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<ChatPane
				cloud={false}
				host={{ organizationId: "org", machineId: "mac" }}
				hostUrl="https://relay.test/hosts/a"
				onOpenSession={() => {}}
				onPendingPromptsSent={() => {}}
				onQueuePrompt={() => {}}
				onReplaced={onReplaced}
				onStartNew={() => {}}
				pendingPrompts={[]}
				sessionId="chat-1"
				workspaceId="ws-1"
			/>
		</QueryClientProvider>,
	);

async function resumeStoppedChat(
	onReplaced: (sessionId: string) => Promise<void>,
) {
	answer = Promise.resolve({
		live: false,
		session: { harness: "claude", harnessSessionId: "h1", closedByUser: true },
	});
	renderPane(onReplaced);
	await waitFor(() => expect(notice?.action).toBe("Resume"));
	act(() => notice?.onRetry?.());
}

test("a stream that opens again after a drop asks the host about the chat again", async () => {
	answer = Promise.resolve({
		live: true,
		session: { harness: "claude", harnessSessionId: "h1" },
	});
	renderPane(async () => {});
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

test("a resumed chat does not show as stopped again while its replacement opens", async () => {
	const opened = Promise.withResolvers<void>();
	const onReplaced = mock(() => opened.promise);
	await resumeStoppedChat(onReplaced);

	await waitFor(() => expect(onReplaced).toHaveBeenCalledWith("chat-2"));
	await act(async () => {});
	expect(held).toBe(true);
	expect(notice).toBeUndefined();

	await act(async () => opened.resolve());
	await waitFor(() => expect(held).toBe(false));
	expect(onReplaced).toHaveBeenCalledTimes(1);
});

test("a replacement that cannot open gives the stopped chat back with the cause", async () => {
	await resumeStoppedChat(() => Promise.reject("list failed"));

	await waitFor(() => expect(notice?.detail).toBe("list failed"));
	expect(held).toBe(false);
	expect(notice?.action).toBe("Resume");
});
