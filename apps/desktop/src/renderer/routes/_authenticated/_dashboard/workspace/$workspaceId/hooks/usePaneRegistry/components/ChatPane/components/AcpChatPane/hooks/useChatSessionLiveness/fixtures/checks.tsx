import { afterAll, afterEach, expect, jest, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { ChatTransport } from "@superset/chat/client";
import type { HostConnectionStatus } from "@superset/workspace-client";
import type { QueryClient as QueryClientType } from "@tanstack/react-query";

const nativeTimers = {
	setTimeout: globalThis.setTimeout,
	clearTimeout: globalThis.clearTimeout,
	setInterval: globalThis.setInterval,
	clearInterval: globalThis.clearInterval,
	queueMicrotask: globalThis.queueMicrotask,
};
const registered = GlobalRegistrator.isRegistered;
if (!registered) GlobalRegistrator.register();
Object.assign(globalThis, nativeTimers);
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type State = "connecting" | "open" | "reconnecting";
type Session = Awaited<ReturnType<ChatTransport["getSession"]>>;
const live: Session = { live: true, session: null, cursor: null };
const stopped: Session = { live: false, session: null, cursor: null };
let hostUrl = "https://sandbox-a";
let launching = false;

function makeHost() {
	let status: HostConnectionStatus = { state: "open", since: 0, probe: null };
	let refs = 0;
	const listeners = new Set<(status: HostConnectionStatus) => void>();
	return {
		read: async (_signal?: AbortSignal): Promise<Session> => live,
		getConnectionStatus: () => status,
		subscribeConnectionStatus(
			callback: (status: HostConnectionStatus) => void,
		) {
			listeners.add(callback);
			return () => listeners.delete(callback);
		},
		retain() {
			refs++;
			return () => refs--;
		},
		emit(next: State) {
			status = { state: next, since: status.since + 1, probe: null };
			for (const listener of listeners) listener(status);
		},
		get retained() {
			return refs;
		},
		get subscribers() {
			return listeners.size;
		},
	};
}

const hosts = new Map<string, ReturnType<typeof makeHost>>();
mock.module("renderer/lib/host-event-bus", () => ({
	getHostEventBus: (url: string) => hosts.get(url),
}));
mock.module("../../../../../../ChatSession/constants", () => ({
	CHAT_COLUMN_CLASSNAME: "",
	CHAT_GUTTER_CLASSNAME: "",
}));
if (!registered) {
	mock.module("@lingui/core/macro", () => ({
		msg: ({ message }: { message: string }) => ({ id: message, message }),
	}));
	mock.module("@lingui/react/macro", () => ({
		Trans: ({ children }: { children?: unknown }) => children,
	}));
}
const { act, cleanup, render, waitFor } = await import(
	"@testing-library/react"
);
const { useEffect } = await import("react");
const { createSessionClient } = await import("@superset/chat/client");
const { useChatSession } = await import("@superset/chat/react");
const { useChatSessionChecksFailing, useChatSessionLiveness } = await import(
	"../useChatSessionLiveness"
);
const transport = {
	getSession: async (_input: unknown, options?: { signal?: AbortSignal }) => {
		const host = hosts.get(hostUrl);
		if (!host) throw new Error(`Missing host ${hostUrl}`);
		return host.read(options?.signal);
	},
};
let current: ReturnType<typeof useChatSessionLiveness>;
let hostChecksFailing = false;
const renderedChecks: boolean[] = [];
function Probe() {
	current = useChatSessionLiveness({
		hostUrl,
		sessionId: "chat",
		transport,
		launching,
		launchRecheckMs: 10,
	});
	hostChecksFailing = useChatSessionChecksFailing(hostUrl).failing;
	renderedChecks.push(current.checking);
	return current.checking ? <div data-testid="held" /> : null;
}
function tree(client: QueryClientType) {
	return (
		<QueryClientProvider client={client}>
			<Probe />
		</QueryClientProvider>
	);
}
const clients: QueryClientType[] = [];
function client() {
	const next = new QueryClient({
		defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
	});
	clients.push(next);
	return next;
}
function deferredSession() {
	let resolve: (session: Session) => void = () => {};
	const promise = new Promise<Session>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

afterEach(() => {
	cleanup();
	for (const next of clients.splice(0)) next.clear();
	for (const host of hosts.values()) {
		expect(host.retained).toBe(0);
		expect(host.subscribers).toBe(0);
	}
	hosts.clear();
	renderedChecks.length = 0;
	hostChecksFailing = false;
	hostUrl = "https://sandbox-a";
	launching = false;
});
afterAll(async () => {
	if (!registered) await GlobalRegistrator.unregister();
});

test("a waking box holds the chat immediately without a tab switch", async () => {
	const host = makeHost();
	host.emit("connecting");
	const pending = deferredSession();
	let reads = 0;
	host.read = () => {
		reads++;
		return pending.promise;
	};
	hosts.set(hostUrl, host);
	const queryClient = client();
	queryClient.setQueryData(
		["acp-chat-session", "chat", hostUrl, host.getConnectionStatus()],
		live,
	);
	const view = render(tree(queryClient));
	expect(renderedChecks[0]).toBe(true);
	expect(view.getByTestId("held")).toBeTruthy();
	expect(current.checking).toBe(true);
	expect(hostChecksFailing).toBe(false);
	expect(current.stored).toBeUndefined();
	expect(reads).toBe(0);
	await act(async () => host.emit("open"));
	expect(view.getByTestId("held")).toBeTruthy();
	expect(reads).toBe(1);
	await act(async () => pending.resolve(stopped));
	await waitFor(() => expect(current.stored?.live).toBe(false));
});

test("reopening a chat on the same connection stays usable and rechecks in the background", async () => {
	const host = makeHost();
	const pending = deferredSession();
	let reads = 0;
	host.read = () => {
		reads++;
		return pending.promise;
	};
	hosts.set(hostUrl, host);
	const queryClient = client();
	queryClient.setQueryData(
		["acp-chat-session", "chat", hostUrl, host.getConnectionStatus()],
		live,
	);
	render(tree(queryClient));
	expect(renderedChecks[0]).toBe(false);
	expect(current.stored?.live).toBe(true);
	expect(reads).toBe(1);
	await act(async () => pending.resolve(stopped));
	await waitFor(() => {
		expect(current.checking).toBe(false);
		expect(current.stored?.live).toBe(false);
	});
	expect(renderedChecks).not.toContain(true);
});

test("a reconnect rechecks liveness without a sessions-changed event", async () => {
	const host = makeHost();
	hosts.set(hostUrl, host);
	render(tree(client()));
	await waitFor(() => expect(current.stored?.live).toBe(true));
	const pending = deferredSession();
	host.read = () => pending.promise;
	await act(async () => host.emit("reconnecting"));
	expect(current.checking).toBe(true);
	expect(current.stored).toBeUndefined();
	await act(async () => host.emit("open"));
	await waitFor(() => {
		expect(current.checking).toBe(true);
		expect(current.stored).toBeUndefined();
	});
	await act(async () => pending.resolve(stopped));
	await waitFor(() => expect(current.stored?.live).toBe(false));
});

test("a routine background check keeps the verified chat available", async () => {
	const host = makeHost();
	hosts.set(hostUrl, host);
	const queryClient = client();
	render(tree(queryClient));
	await waitFor(() => expect(current.stored?.live).toBe(true));
	const pending = deferredSession();
	host.read = () => pending.promise;
	let refreshed: Promise<void> = Promise.resolve();
	await act(async () => {
		refreshed = queryClient.invalidateQueries({
			queryKey: ["acp-chat-session", "chat"],
		});
	});
	expect(current.checking).toBe(false);
	expect(current.stored?.live).toBe(true);
	await act(async () => {
		pending.resolve(stopped);
		await refreshed;
	});
	await waitFor(() => expect(current.stored?.live).toBe(false));
});

test("a new sandbox address cannot reuse the previous process's liveness", async () => {
	const oldHost = makeHost();
	hosts.set(hostUrl, oldHost);
	const queryClient = client();
	const view = render(tree(queryClient));
	await waitFor(() => expect(current.stored?.live).toBe(true));
	const newHost = makeHost();
	const pending = deferredSession();
	newHost.read = () => pending.promise;
	hostUrl = "https://sandbox-b";
	hosts.set(hostUrl, newHost);
	view.rerender(tree(queryClient));
	expect(current.checking).toBe(true);
	expect(current.stored).toBeUndefined();
	await act(async () => pending.resolve(stopped));
	await waitFor(() => expect(current.stored?.live).toBe(false));
});

test("a failed liveness check recovers without another connection event", async () => {
	jest.useFakeTimers();
	try {
		const host = makeHost();
		let attempts = 0;
		host.read = async () => {
			attempts++;
			throw new Error("HTTP is temporarily unavailable");
		};
		hosts.set(hostUrl, host);
		const queryClient = client();
		queryClient.setQueryDefaults(["acp-chat-session"], {
			retry: 2,
			retryDelay: 10,
		});
		await act(async () => {
			render(tree(queryClient));
		});
		await act(async () => jest.advanceTimersByTime(10));
		await act(async () => jest.advanceTimersByTime(10));
		await act(async () => jest.advanceTimersByTime(0));
		expect(attempts).toBe(3);
		expect(current.checking).toBe(true);
		expect(hostChecksFailing).toBe(true);
		expect(current.stored).toBeUndefined();
		expect(
			queryClient.getQueryState([
				"acp-chat-session",
				"chat",
				hostUrl,
				host.getConnectionStatus(),
			])?.status,
		).toBe("error");
		host.read = async () => live;
		await act(async () => jest.advanceTimersByTime(2_000));
		await act(async () => jest.advanceTimersByTime(0));
		expect(current.checking).toBe(false);
		expect(hostChecksFailing).toBe(false);
		expect(current.stored?.live).toBe(true);
	} finally {
		cleanup();
		jest.useRealTimers();
	}
});

test("a failed liveness check does not expose the cached live process", async () => {
	const host = makeHost();
	host.read = async () => {
		throw new Error("sandbox is waking up");
	};
	hosts.set(hostUrl, host);
	const queryClient = client();
	const queryKey = [
		"acp-chat-session",
		"chat",
		hostUrl,
		host.getConnectionStatus(),
	];
	queryClient.setQueryData(queryKey, live);
	render(tree(queryClient));
	await waitFor(() =>
		expect(queryClient.getQueryState(queryKey)?.status).toBe("error"),
	);
	expect(current.checking).toBe(true);
	expect(current.stored).toBeUndefined();
});

test("a launching pane asks again until the box has made the chat", async () => {
	jest.useFakeTimers();
	try {
		launching = true;
		const host = makeHost();
		hosts.set(hostUrl, host);
		host.read = async () => stopped;
		await act(async () => {
			render(tree(client()));
		});
		await act(async () => jest.advanceTimersByTime(0));
		expect(current.stored?.session).toBeNull();
		const made = { ...live, session: { sessionId: "chat" } } as Session;
		host.read = async () => made;
		await act(async () => jest.advanceTimersByTime(10));
		await act(async () => jest.advanceTimersByTime(0));
		expect(current.stored?.session).not.toBeNull();
	} finally {
		cleanup();
		jest.useRealTimers();
	}
});

test("a hung shared read that is given up no longer holds the chat once the next read answers", async () => {
	const host = makeHost();
	const signals: (AbortSignal | undefined)[] = [];
	host.read = (signal) => {
		signals.push(signal);
		return signals.length === 1
			? new Promise<Session>(() => {})
			: Promise.resolve(live);
	};
	hosts.set(hostUrl, host);
	const queryClient = client();
	queryClient.setQueryDefaults(["acp-chat-session"], { retry: 2 });
	const limit = new AbortController();
	let hung: Promise<unknown> = Promise.resolve();
	function Reader({ read }: { read: typeof current.read }) {
		useEffect(() => {
			hung = read?.(limit.signal).catch(() => "given up") ?? hung;
		}, [read]);
		return null;
	}
	function Pane() {
		current = useChatSessionLiveness({ hostUrl, sessionId: "chat", transport });
		return <Reader read={current.read} />;
	}
	render(
		<QueryClientProvider client={queryClient}>
			<Pane />
		</QueryClientProvider>,
	);
	expect(signals).toHaveLength(1);
	expect(current.checking).toBe(true);

	await act(async () => limit.abort());
	expect(await hung).toBe("given up");
	expect(signals[0]?.aborted).toBe(true);
	await act(async () => {
		await current.read?.(new AbortController().signal);
	});
	expect(signals).toHaveLength(2);
	await waitFor(() => expect(current.checking).toBe(false));
	expect(current.stored?.live).toBe(true);
});

test("a session read that is under way answers the check, and a new request replaces it when it fails", async () => {
	const host = makeHost();
	let reads = 0;
	host.read = async () => {
		reads++;
		return live;
	};
	hosts.set(hostUrl, host);
	const queryClient = client();
	queryClient.setQueryDefaults(["acp-chat-session"], {
		retry: 2,
		retryDelay: 0,
	});
	let underWay: Promise<Session> = Promise.resolve(stopped);
	function Reader({ read }: { read: typeof current.read }) {
		useEffect(() => {
			void read?.(undefined, underWay);
		}, [read]);
		return null;
	}
	function Pane() {
		current = useChatSessionLiveness({ hostUrl, sessionId: "chat", transport });
		return <Reader read={current.read} />;
	}
	const pane = () => (
		<QueryClientProvider client={queryClient}>
			<Pane />
		</QueryClientProvider>
	);
	const view = render(pane());
	await waitFor(() => expect(current.stored?.live).toBe(false));
	expect(reads).toBe(0);
	view.unmount();
	queryClient.clear();

	underWay = Promise.reject(new Error("offline"));
	render(pane());
	await waitFor(() => expect(current.stored?.live).toBe(true));
	expect(reads).toBe(1);
});

test("a check that the chat's load limit ends asks again at once, and one the host refuses waits", async () => {
	jest.useFakeTimers();
	const advance = async (ms: number) => {
		await act(async () => jest.advanceTimersByTime(ms));
		await act(async () => jest.advanceTimersByTime(0));
	};
	try {
		for (const end of ["limit", "host"]) {
			const host = makeHost();
			const lost = Promise.withResolvers<Session>();
			let reads = 0;
			host.read = (signal) => {
				reads++;
				if (reads > 1) return Promise.resolve(live);
				signal?.addEventListener("abort", () =>
					lost.reject(new Error("aborted")),
				);
				return lost.promise;
			};
			hosts.set(hostUrl, host);
			const chat = createSessionClient({
				sessionId: `chat-${end}`,
				transport: {
					getOutline: async () => ({
						ok: true,
						outline: {
							session: { status: "idle", harness: "claude" },
							turns: [],
							items: [],
							cursor: { epoch: "e1", seq: 1 },
						},
					}),
				} as unknown as ChatTransport,
				streamBaseUrl: hostUrl,
				createSocket: () => ({
					onopen: null,
					onmessage: null,
					onclose: null,
					onerror: null,
					close() {},
				}),
			});
			let status = "loading";
			function View({ read }: { read: typeof current.read }) {
				status = useChatSession({ client: chat, readSession: read }).status;
				return null;
			}
			function Pane() {
				current = useChatSessionLiveness({
					hostUrl,
					sessionId: "chat",
					transport,
				});
				return <View read={current.read} />;
			}
			const queryClient = client();
			const view = render(
				<QueryClientProvider client={queryClient}>
					<Pane />
				</QueryClientProvider>,
			);
			await advance(9_900);
			expect(status).toBe("ready");
			expect(reads).toBe(1);
			if (end === "limit") {
				await advance(100);
			} else {
				lost.reject(new Error("refused"));
				await advance(0);
				await advance(1_900);
				expect(reads).toBe(1);
				expect(current.checking).toBe(true);
				await advance(100);
			}
			expect(reads).toBe(2);
			expect(current.checking).toBe(false);
			view.unmount();
			queryClient.clear();
			chat.close();
		}
	} finally {
		cleanup();
		jest.useRealTimers();
	}
});
