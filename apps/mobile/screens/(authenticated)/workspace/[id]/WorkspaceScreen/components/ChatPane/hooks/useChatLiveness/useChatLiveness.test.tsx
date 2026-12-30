import { afterAll, afterEach, expect, test } from "bun:test";
import type {
	ChatTransport,
	SessionClient,
	StreamSocket,
} from "@superset/chat/client";
import { createSessionClient } from "@superset/chat/client";
import { useChatSession } from "@superset/chat/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { ChatSessionViewProps } from "../../../../../components/ChatSessionView";
import { useChatLiveness } from "./useChatLiveness";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, render, waitFor } = await import(
	"@testing-library/react"
);
afterEach(cleanup);

const HOST_URL = "http://host.test";
const CURSOR = { epoch: "e1", seq: 1 };

function chatHost() {
	const requests: string[] = [];
	const answers: Record<string, unknown> = {
		getSession: {
			live: true,
			cursor: CURSOR,
			session: { harness: "claude", harnessSessionId: "agent-1" },
		},
		getOutline: {
			ok: true,
			outline: {
				session: { status: "idle", harness: "claude" },
				turns: [],
				items: [],
				cursor: CURSOR,
			},
		},
	};
	const transport = new Proxy({} as ChatTransport, {
		get: (_, procedure: string) => async () => {
			requests.push(procedure);
			return answers[procedure];
		},
	});
	const createSocket = (): StreamSocket => {
		requests.push("stream");
		const socket: StreamSocket = {
			onopen: null,
			onmessage: null,
			onclose: null,
			onerror: null,
			close() {},
		};
		queueMicrotask(() => act(() => void socket.onopen?.()));
		return socket;
	};
	return { requests, transport, createSocket };
}

function openChat(
	host: ReturnType<typeof chatHost>,
	sessionId: string,
	queries: QueryClient,
) {
	const client: SessionClient = createSessionClient({
		sessionId,
		transport: host.transport,
		streamBaseUrl: HOST_URL,
		createSocket: host.createSocket,
	});
	const shown = {} as {
		chat: ReturnType<typeof useChatSession>;
		liveness: ReturnType<typeof useChatLiveness>;
	};
	function View({ readSession }: Pick<ChatSessionViewProps, "readSession">) {
		shown.chat = useChatSession({ client, hostReady: true, readSession });
		return null;
	}
	// The view is a child, as in ChatPane, so its load starts before the pane's check.
	function Pane({ connection }: { connection: number }) {
		shown.liveness = useChatLiveness({
			transport: host.transport,
			hostUrl: HOST_URL,
			sessionId,
			connection,
		});
		return <View readSession={shown.liveness.read} />;
	}
	const pane = (connection: number) => (
		<QueryClientProvider client={queries}>
			<Pane connection={connection} />
		</QueryClientProvider>
	);
	const { rerender, unmount } = render(pane(0));
	return {
		shown,
		unmount,
		reconnect: (connection: number) => rerender(pane(connection)),
	};
}

test("a chat without a host is not asked for", async () => {
	const queries = new QueryClient();
	const shown = {} as { liveness: ReturnType<typeof useChatLiveness> };
	function Pane() {
		shown.liveness = useChatLiveness({
			transport: null,
			hostUrl: null,
			sessionId: "chat-1",
			connection: 0,
		});
		return null;
	}
	render(
		<QueryClientProvider client={queries}>
			<Pane />
		</QueryClientProvider>,
	);
	await act(async () => {});
	expect(queries.isFetching()).toBe(0);
	expect(shown.liveness).toMatchObject({
		check: undefined,
		checking: true,
		read: undefined,
	});
	queries.clear();
});

test("a chat open asks for the session once, and a wake asks again", async () => {
	const host = chatHost();
	const queries = new QueryClient();
	const sessionId = crypto.randomUUID();
	const open = async () => {
		host.requests.length = 0;
		const view = openChat(host, sessionId, queries);
		await waitFor(() => {
			expect(view.shown.chat.connection).toBe("open");
			expect(view.shown.liveness.checking).toBe(false);
		});
		return view;
	};

	const first = await open();
	expect([...host.requests].sort()).toEqual([
		"getOutline",
		"getSession",
		"stream",
	]);
	first.unmount();

	const again = await open();
	expect([...host.requests].sort()).toEqual(["getSession", "stream"]);

	host.requests.length = 0;
	again.reconnect(1);
	expect(again.shown.liveness.checking).toBe(true);
	await waitFor(() => expect(again.shown.liveness.checking).toBe(false));
	expect(host.requests).toEqual(["getSession"]);
	again.unmount();
	queries.clear();
});
