import { afterAll, afterEach, expect, jest, test } from "bun:test";
import type {
	ChatTransport,
	SessionClient,
	StreamSocket,
} from "@superset/chat/client";
import { createSessionClient } from "@superset/chat/client";
import { prefetchChatSession, useChatSession } from "@superset/chat/react";
import {
	environmentManager,
	isServer,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { ChatSessionViewProps } from "../../../../../components/ChatSessionView";
import { useChatLiveness } from "./useChatLiveness";

registerDom();
// React Query loads before the DOM does, and on a server it does not check again after a failure.
environmentManager.setIsServer(() => false);
afterAll(() => {
	environmentManager.setIsServer(() => isServer);
	unregisterDom();
});
const { act, cleanup, render, waitFor } = await import(
	"@testing-library/react"
);
afterEach(cleanup);

const HOST_URL = "http://host.test";
const CURSOR = { epoch: "e1", seq: 1 };

function chatHost({ lost = 0 } = {}) {
	const requests: string[] = [];
	const aborted: string[] = [];
	let refuse = () => {};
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
		get:
			(_, procedure: string) =>
			(_input: unknown, options?: { signal?: AbortSignal }) => {
				requests.push(procedure);
				if (procedure !== "getSession" || lost === 0)
					return Promise.resolve(answers[procedure]);
				lost -= 1;
				return new Promise((_, reject) => {
					refuse = () => reject(new Error("refused"));
					options?.signal?.addEventListener("abort", () => {
						aborted.push(procedure);
						reject(new Error("aborted"));
					});
				});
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
	return {
		requests,
		aborted,
		transport,
		createSocket,
		lose: (count: number) => {
			lost = count;
		},
		refuseLost: () => refuse(),
		sessionReads: () =>
			requests.filter((procedure) => procedure === "getSession").length,
	};
}

function clientOf(
	host: ReturnType<typeof chatHost>,
	sessionId: string,
): SessionClient {
	return createSessionClient({
		sessionId,
		transport: host.transport,
		streamBaseUrl: HOST_URL,
		createSocket: host.createSocket,
	});
}

function openChat(
	host: ReturnType<typeof chatHost>,
	sessionId: string,
	queries: QueryClient,
) {
	const client = clientOf(host, sessionId);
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

async function advance(ms: number) {
	await act(async () => void jest.advanceTimersByTime(ms));
	await act(async () => void jest.advanceTimersByTime(0));
}

test("a lost session read holds the chat only until the retry of a re-open answers", async () => {
	const queries = new QueryClient();
	const sessionId = crypto.randomUUID();
	const first = openChat(chatHost(), sessionId, queries);
	await waitFor(() => expect(first.shown.chat.status).toBe("ready"));
	first.unmount();
	queries.clear();

	jest.useFakeTimers();
	try {
		const host = chatHost({ lost: 1 });
		const view = openChat(host, sessionId, queries);
		await advance(9_900);
		expect(host.requests).toEqual(["getSession"]);
		expect(view.shown.liveness.checking).toBe(true);

		await advance(100);
		await advance(250);
		expect(view.shown.chat.status).toBe("ready");
		expect(view.shown.liveness).toMatchObject({
			checking: false,
			check: { live: true },
		});
		expect(host.aborted).toEqual(["getSession"]);
		await advance(60_000);
		expect(host.requests).toEqual(["getSession", "getSession", "stream"]);
		view.unmount();
	} finally {
		queries.clear();
		jest.useRealTimers();
	}
});

test("a lost session read does not hold a chat that its outline has opened", async () => {
	jest.useFakeTimers();
	const queries = new QueryClient();
	try {
		const host = chatHost({ lost: 1 });
		const view = openChat(host, crypto.randomUUID(), queries);
		await advance(0);
		expect(view.shown.chat.status).toBe("ready");
		expect(view.shown.liveness.checking).toBe(true);

		await advance(9_900);
		expect(host.sessionReads()).toBe(1);
		await advance(100);
		expect(host.aborted).toEqual(["getSession"]);
		expect(view.shown.liveness).toMatchObject({
			checking: false,
			check: { live: true },
		});
		await advance(60_000);
		expect(host.sessionReads()).toBe(2);
		view.unmount();
	} finally {
		queries.clear();
		jest.useRealTimers();
	}
});

test("a session read the host refuses is asked again after two seconds", async () => {
	jest.useFakeTimers();
	const queries = new QueryClient();
	try {
		const host = chatHost({ lost: 1 });
		const view = openChat(host, crypto.randomUUID(), queries);
		await advance(1_000);
		expect(view.shown.chat.status).toBe("ready");
		host.refuseLost();
		await advance(0);
		await advance(1_900);
		expect(host.sessionReads()).toBe(1);
		expect(view.shown.liveness.checking).toBe(true);
		await advance(100);
		expect(host.sessionReads()).toBe(2);
		expect(view.shown.liveness.checking).toBe(false);
		view.unmount();
	} finally {
		queries.clear();
		jest.useRealTimers();
	}
});

test("a closed chat's read limit leaves the read of its next open alone", async () => {
	jest.useFakeTimers();
	const queries = new QueryClient();
	try {
		const host = chatHost({ lost: 1 });
		const sessionId = crypto.randomUUID();
		openChat(host, sessionId, queries).unmount();
		await advance(5_000);
		const again = openChat(host, sessionId, queries);
		await advance(9_900);
		expect(host.sessionReads()).toBe(1);
		await advance(100);
		expect(host.sessionReads()).toBe(2);
		expect(again.shown.liveness.checking).toBe(false);
		again.unmount();
	} finally {
		queries.clear();
		jest.useRealTimers();
	}
});

test("a chat that joins a prefetch is checked with the session the prefetch read", async () => {
	const host = chatHost();
	const queries = new QueryClient();
	const sessionId = crypto.randomUUID();
	const prefetched = prefetchChatSession(clientOf(host, sessionId));
	const view = openChat(host, sessionId, queries);
	await waitFor(() => {
		expect(view.shown.chat.connection).toBe("open");
		expect(view.shown.liveness).toMatchObject({
			checking: false,
			check: { live: true },
		});
	});
	expect(await prefetched).toBe(true);
	expect([...host.requests].sort()).toEqual([
		"getOutline",
		"getSession",
		"stream",
	]);
	view.unmount();
	queries.clear();
});

test.each([
	"under way",
	"finished",
])("a session read lost with a prefetch %s holds the chat no longer than any other", async (prefetch) => {
	jest.useFakeTimers();
	const queries = new QueryClient();
	try {
		const host = chatHost();
		const sessionId = crypto.randomUUID();
		if (prefetch === "under way") host.lose(1);
		const prefetched = prefetchChatSession(clientOf(host, sessionId));
		if (prefetch === "finished") {
			await prefetched;
			host.lose(1);
		}
		const sent = host.sessionReads();
		const view = openChat(host, sessionId, queries);
		await advance(0);
		expect(view.shown.chat.status).toBe("ready");
		expect(view.shown.liveness.checking).toBe(true);
		expect(host.sessionReads()).toBe(prefetch === "finished" ? sent + 1 : sent);

		const before = host.sessionReads();
		await advance(10_000);
		expect(view.shown.liveness).toMatchObject({
			checking: false,
			check: { live: true },
		});
		expect(host.sessionReads()).toBe(before + 1);
		view.unmount();
	} finally {
		queries.clear();
		jest.useRealTimers();
	}
});
