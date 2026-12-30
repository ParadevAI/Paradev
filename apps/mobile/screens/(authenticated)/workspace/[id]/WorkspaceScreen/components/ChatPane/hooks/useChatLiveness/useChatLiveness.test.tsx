import { afterAll, afterEach, expect, test } from "bun:test";
import type {
	ChatTransport,
	SessionClient,
	StreamSocket,
} from "@superset/chat/client";
import { createSessionClient } from "@superset/chat/client";
import { useChatSession } from "@superset/chat/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
// React keeps the timers it loads with; loaded after registerDom, they die with this file's window.
import "react-dom/client";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import { useChatLiveness } from "./useChatLiveness";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook, waitFor } = await import(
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
	return renderHook(
		(props: { connection: number }) => ({
			chat: useChatSession({ client }),
			liveness: useChatLiveness({
				transport: host.transport,
				hostUrl: HOST_URL,
				sessionId,
				connection: props.connection,
			}),
		}),
		{
			initialProps: { connection: 0 },
			wrapper: ({ children }: { children: ReactNode }) => (
				<QueryClientProvider client={queries}>{children}</QueryClientProvider>
			),
		},
	);
}

test("a chat open asks for the session once, and a wake asks again", async () => {
	const host = chatHost();
	const queries = new QueryClient();
	const sessionId = crypto.randomUUID();
	const open = async () => {
		host.requests.length = 0;
		const view = openChat(host, sessionId, queries);
		await waitFor(() => {
			expect(view.result.current.chat.connection).toBe("open");
			expect(view.result.current.liveness.checking).toBe(false);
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
	again.rerender({ connection: 1 });
	expect(again.result.current.liveness.checking).toBe(true);
	await waitFor(() =>
		expect(again.result.current.liveness.checking).toBe(false),
	);
	expect(host.requests).toEqual(["getSession"]);
	again.unmount();
	queries.clear();
});
