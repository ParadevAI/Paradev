import { describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { ChatRuntime, FakeHarnessScript } from "@superset/chat-runtime";
import {
	createChatCallerFactory,
	createChatRouter,
} from "@superset/chat-runtime";
import {
	agentMessage,
	createManualSchedule,
	createRecordingSink,
	createTestRuntime,
	FAKE_HARNESS,
	fakeHarnessRegistry,
	turn,
	waitFor,
} from "@superset/chat-runtime/testing";
import type { ChatTransport, SessionClient } from "../../client";
import { createSessionClient } from "../../client";
import {
	emptySnapshot,
	reduceMany,
	type SessionSnapshot,
	snapshotFromOutline,
} from "../../core";
import type { DurableEnvelope, DurableEvent } from "../../protocol/envelope";
import type { ToolCall } from "../../protocol/items";
import { createManualWait } from "../../testing/manualWait";
import { createMemoryStreamServer } from "../../testing/memoryStream";
import { registerDom } from "../../testing/registerDom";
import type {
	ChatSession,
	FrameScheduler,
	ReadSession,
} from "./useChatSession";
import {
	DEFAULT_DELTAS,
	MAX_MISSED_EVENTS,
	prefetchChatSession,
	useChatSession,
} from "./useChatSession";
import { saveOpenSnapshots } from "./utils/openSnapshots";
import {
	cachedSnapshot,
	cacheSnapshot,
	clearSnapshots,
	forgetSnapshot,
	setSnapshotStorage,
} from "./utils/snapshotCache";

registerDom();
const {
	act,
	render,
	waitFor: domWaitFor,
} = await import("@testing-library/react");

function turnScript(
	turnId: string,
	itemId: string,
): FakeHarnessScript["turns"][number] {
	return [
		{ kind: "turn", turn: turn(turnId) },
		{ kind: "item", item: agentMessage(itemId, "done"), turnId },
		{
			kind: "turn",
			turn: turn(turnId, { status: "completed", completedAtMs: 2 }),
		},
		{ kind: "session", session: { status: "idle" } },
	];
}

const SCRIPT: FakeHarnessScript = {
	turns: [turnScript("t1", "a1"), turnScript("t2", "a2")],
};

type Stack = {
	runtime: ChatRuntime;
	transport: ChatTransport;
	server: ReturnType<typeof createMemoryStreamServer>;
	sessionId: string;
	makeClient(overrides?: {
		wait?: ReturnType<typeof createManualWait>["wait"];
		transport?: ChatTransport;
	}): SessionClient;
};

async function startStack(): Promise<Stack> {
	const { harnesses } = fakeHarnessRegistry(SCRIPT);
	const runtime = createTestRuntime({ harnesses });
	const router = createChatRouter(runtime, {
		resolveCwd: () => "/tmp/workspace",
	});
	const transport: ChatTransport = createChatCallerFactory(router)({});
	const server = createMemoryStreamServer(runtime);
	const created = await transport.createSession({
		commandId: randomUUID(),
		workspaceId: "workspace-1",
		harness: FAKE_HARNESS,
	});
	return {
		runtime,
		transport,
		server,
		sessionId: created.sessionId,
		makeClient: (overrides = {}) =>
			createSessionClient({
				sessionId: created.sessionId,
				transport: overrides.transport ?? transport,
				streamBaseUrl: "ws://test/chat-v3",
				createSocket: server.createSocket,
				wait: overrides.wait,
			}),
	};
}

function olderHost(transport: ChatTransport): ChatTransport {
	return new Proxy(transport, {
		get: (target, prop, receiver) =>
			prop === "getOutline"
				? () => Promise.reject(new Error("No procedure found"))
				: Reflect.get(target, prop, receiver),
	});
}

const OMITTED_TOOL: ToolCall = {
	id: "tool-1",
	kind: "tool_call",
	startedAtMs: 1,
	title: "ls",
	toolKind: "execute",
	toolName: "Bash",
	status: "completed",
	content: [],
	bodyOmitted: true,
};

function withOmittedTool(transport: ChatTransport): ChatTransport {
	return new Proxy(transport, {
		get: (target, prop, receiver) => {
			if (prop === "getOutline") {
				return async (input: { sessionId: string }) => {
					const result = await target.getOutline(input);
					if (!result.ok) return result;
					const turnId = result.outline.turns[0]?.id ?? "t1";
					return {
						ok: true,
						outline: {
							...result.outline,
							items: [...result.outline.items, { item: OMITTED_TOOL, turnId }],
						},
					};
				};
			}
			if (prop === "getItemBodies") {
				return async () => ({
					ok: true,
					items: [
						{
							item: {
								...OMITTED_TOOL,
								bodyOmitted: undefined,
								content: [{ type: "text", text: "a\nb" }],
							},
							turnId: "t1",
						},
					],
				});
			}
			return Reflect.get(target, prop, receiver);
		},
	});
}

let latest: ChatSession | null = null;
let renders = 0;

function Probe(props: {
	client: SessionClient | null;
	sessionId?: string;
	sendEnabled?: boolean;
	snapshotWorktree?: boolean;
	scheduler?: FrameScheduler;
	pageSize?: number;
	wait?: ReturnType<typeof createManualWait>["wait"];
	mintId?: () => string;
	hostReady?: boolean;
	readSession?: SessionClient["getSession"];
}) {
	renders += 1;
	latest = useChatSession({
		client: props.client,
		sessionId: props.sessionId ?? "",
		sendEnabled: props.sendEnabled,
		snapshotWorktree: props.snapshotWorktree,
		deltas: [],
		scheduler: props.scheduler,
		pageSize: props.pageSize,
		wait: props.wait,
		mintId: props.mintId,
		hostReady: props.hostReady,
		readSession: props.readSession,
	});
	return null;
}

function session(): ChatSession {
	if (!latest) throw new Error("hook not rendered");
	return latest;
}

function unreachableUntil(
	transport: ChatTransport,
	reachable: () => boolean,
): { transport: ChatTransport; prompts: () => number } {
	let prompts = 0;
	const refuse = () => Promise.reject(new Error("fetch failed"));
	const prompt: ChatTransport["prompt"] = (input) => {
		prompts += 1;
		return reachable() ? transport.prompt(input) : refuse();
	};
	return {
		transport: new Proxy(transport, {
			get: (target, key) =>
				key === "prompt"
					? prompt
					: reachable()
						? Reflect.get(target, key)
						: refuse,
		}),
		prompts: () => prompts,
	};
}

function heldUntilReleased(transport: ChatTransport): {
	transport: ChatTransport;
	requested: string[];
	release: () => void;
} {
	const requested: string[] = [];
	let release = () => {};
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	return {
		transport: new Proxy(transport, {
			get: (target, prop, receiver) => {
				if (prop !== "getSession" && prop !== "getOutline") {
					return Reflect.get(target, prop, receiver);
				}
				return async (input: { sessionId: string }) => {
					requested.push(prop);
					await released;
					return prop === "getSession"
						? target.getSession(input)
						: target.getOutline(input);
				};
			},
		}),
		requested,
		release: () => release(),
	};
}

function runSql(stack: Stack, sql: string): void {
	(stack.runtime.db.$client as unknown as { exec(sql: string): void }).exec(
		sql,
	);
}

async function discardSession(stack: Stack): Promise<void> {
	await stack.transport.closeSession({ sessionId: stack.sessionId });
	stack.runtime.journal.discard(stack.sessionId);
}

function breakJournal(stack: Stack): () => void {
	runSql(
		stack,
		`INSERT INTO chat_journal (session_id, epoch, seq, ts, event_json)
		 SELECT session_id, epoch, MAX(seq) + 1, 0, '{}' FROM chat_journal
		 GROUP BY session_id, epoch`,
	);
	return () => runSql(stack, "DELETE FROM chat_journal WHERE ts = 0");
}

async function promptAndSettle(stack: Stack, text: string): Promise<void> {
	const writer = stack.makeClient();
	await writer.prompt({
		clientId: randomUUID(),
		content: [{ type: "text", text }],
	});
	writer.close();
	await waitFor(
		() => stack.runtime.sessions.get(stack.sessionId)?.status === "idle",
	);
}

async function fullSeed(stack: Stack): Promise<SessionSnapshot> {
	const result = await stack.transport.getOutline({
		sessionId: stack.sessionId,
	});
	return result.ok ? snapshotFromOutline(result.outline) : emptySnapshot();
}

/** A chat with one finished turn, opened and closed once. */
async function openedOnce(): Promise<Stack> {
	const stack = await startStack();
	await promptAndSettle(stack, "hello");
	const client = stack.makeClient();
	const view = render(<Probe client={client} />);
	await domWaitFor(() => expect(session().connection).toBe("open"));
	view.unmount();
	client.close();
	return stack;
}

/** Runs waits in time order, so a test can say when a retry happens. */
function createClock() {
	let now = 0;
	let waits: { at: number; run: () => void }[] = [];
	return {
		wait: (run: () => void, delayMs: number) => {
			const entry = { at: now + delayMs, run };
			waits.push(entry);
			return () => {
				waits = waits.filter((other) => other !== entry);
			};
		},
		advanceTo: async (time: number) => {
			for (;;) {
				await act(async () => {});
				const next = waits
					.filter(({ at }) => at <= time)
					.sort((a, b) => a.at - b.at)[0];
				if (!next) break;
				now = next.at;
				waits = waits.filter((other) => other !== next);
				await act(async () => next.run());
			}
			now = time;
		},
	};
}

/** Records the reads of a transport; one named in `silent` never answers. */
function recordedReads(
	transport: ChatTransport,
	{ silent = [] }: { silent?: readonly string[] } = {},
) {
	const reads: string[] = [];
	return {
		reads,
		transport: new Proxy(transport, {
			get: (target, prop, receiver) => {
				const name = String(prop);
				if (!name.startsWith("get")) return Reflect.get(target, prop, receiver);
				return (input: never) => {
					reads.push(name);
					return silent.includes(name)
						? new Promise(() => {})
						: Reflect.get(target, prop, receiver)(input);
				};
			},
		}),
	};
}

function journal(stack: Stack, item: object): DurableEnvelope {
	return stack.runtime.journal.appendEnvelope(stack.sessionId, {
		type: "item",
		item,
		turnId: "t1",
	} as DurableEvent);
}

function append(stack: Stack, item: object) {
	stack.runtime.subscriptions.publish(journal(stack, item));
}

function resetStream(stack: Stack) {
	stack.runtime.subscriptions.publish({
		v: 1,
		sessionId: stack.sessionId,
		ts: Date.now(),
		reset: { reason: "journal_missing" },
	});
}

/** Holds each outline read until the test lets the oldest one ask the host. */
function heldOutlines(transport: ChatTransport) {
	const held: (() => void)[] = [];
	return {
		held,
		transport: new Proxy(transport, {
			get: (target, prop, receiver) =>
				prop === "getOutline"
					? async (input: { sessionId: string }) => {
							const answer = await target.getOutline(input);
							await new Promise<void>((resolve) => held.push(resolve));
							return answer;
						}
					: Reflect.get(target, prop, receiver),
		}),
	};
}

/** The items the last save would show, and whether the next open continues from it. */
function savedNow(stack: Stack) {
	forgetSnapshot(stack.sessionId);
	saveOpenSnapshots();
	const saved = cachedSnapshot(stack.sessionId);
	return saved && { ids: [...saved.items.keys()], cursor: saved.cursor };
}

function fallTooFarBehind(stack: Stack): void {
	for (let missed = 0; missed <= MAX_MISSED_EVENTS; missed += 1) {
		append(stack, agentMessage("growing", `${missed}`));
	}
}

describe("useChatSession", () => {
	test("keeps retrying while the host is unreachable and loads once it answers", async () => {
		const stack = await startStack();
		let up = false;
		const host = unreachableUntil(stack.transport, () => up);
		const manual = createManualWait();
		const client = stack.makeClient({
			transport: host.transport,
			wait: manual.wait,
		});
		const view = render(<Probe client={client} wait={manual.wait} />);

		await domWaitFor(() => expect(manual.pendingCount()).toBeGreaterThan(0));
		act(() => manual.flush());
		await domWaitFor(() => expect(manual.pendingCount()).toBeGreaterThan(0));
		expect(session().status).toBe("loading");
		expect(session().connection).toBe("closed");

		up = true;
		await domWaitFor(() => {
			act(() => manual.flush());
			expect(session().status).toBe("ready");
		});
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("keeps dialling while the host is not ready, and retries at once when it turns ready", async () => {
		const stack = await startStack();
		let up = false;
		const host = unreachableUntil(stack.transport, () => up);
		const manual = createManualWait();
		const client = stack.makeClient({
			transport: host.transport,
			wait: manual.wait,
		});
		const view = render(
			<Probe client={client} wait={manual.wait} hostReady={false} />,
		);
		await domWaitFor(() => expect(manual.delays).toContain(250));

		up = true;
		view.rerender(<Probe client={client} wait={manual.wait} hostReady />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("without a host, shows the saved chat, asks nothing and starts no timer", async () => {
		const stack = await openedOnce();
		const saved = cachedSnapshot(stack.sessionId);
		const manual = createManualWait();
		const host = recordedReads(stack.transport);
		const client = stack.makeClient({
			transport: host.transport,
			wait: manual.wait,
		});
		const probe = (from: SessionClient | null) => (
			<Probe
				client={from}
				sessionId={stack.sessionId}
				wait={manual.wait}
				readSession={client.getSession}
			/>
		);
		const view = render(probe(null));
		await act(async () => {});
		expect(saved?.items.size).toBeGreaterThan(0);
		expect(session()).toMatchObject({
			snapshot: saved,
			status: "loading",
			connection: "connecting",
			history: "loaded",
			loadAttempts: 0,
		});
		expect(host.reads).toEqual([]);
		expect(stack.server.openConnections()).toEqual([]);
		expect(manual.delays).toEqual([]);

		view.rerender(probe(client));
		await domWaitFor(() => expect(session().connection).toBe("open"));
		expect(host.reads).toEqual(["getSession"]);
		expect(session().loadAttempts).toBe(1);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("without a host, refuses a prompt and a command", async () => {
		const view = render(<Probe client={null} sessionId="no-host" />);
		expect(() => session().sendPrompt([{ type: "text", text: "hi" }])).toThrow(
			"no host",
		);
		await expect(session().setMode("plan")).rejects.toThrow("no host");
		expect(session().outbox).toEqual([]);
		view.unmount();
	});

	test("a prompt's ids come from the given maker", async () => {
		const stack = await startStack();
		const client = stack.makeClient();
		let minted = 0;
		const mintId = () => `own-${++minted}`;
		const view = render(<Probe client={client} mintId={mintId} />);
		let entry: ReturnType<ChatSession["sendPrompt"]> | undefined;
		act(() => {
			entry = session().sendPrompt([{ type: "text", text: "hi" }]);
		});
		expect(entry).toMatchObject({ commandId: "own-1", clientId: "own-2" });
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a ready flip leaves a first load in flight alone", async () => {
		const stack = await startStack();
		const host = heldUntilReleased(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} hostReady={false} />);
		await domWaitFor(() => expect(host.requested).toContain("getSession"));
		const requested = host.requested.length;

		view.rerender(<Probe client={client} hostReady />);
		await act(async () => {});
		expect(host.requested.length).toBe(requested);
		host.release();
		await domWaitFor(() => expect(session().status).toBe("ready"));
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});
	test("a load that fails after a ready flip retries at once", async () => {
		const stack = await startStack();
		let refuse = (_error: Error) => {};
		let calls = 0;
		const transport = new Proxy(stack.transport, {
			get: (target, key) =>
				key === "getSession"
					? (input: { sessionId: string }) =>
							++calls === 1
								? new Promise((_, reject) => {
										refuse = reject;
									})
								: target.getSession(input)
					: Reflect.get(target, key),
		});
		const manual = createManualWait();
		const client = stack.makeClient({ transport, wait: manual.wait });
		const view = render(
			<Probe client={client} wait={manual.wait} hostReady={false} />,
		);
		await domWaitFor(() => expect(calls).toBe(1));

		view.rerender(<Probe client={client} wait={manual.wait} hostReady />);
		act(() => refuse(new Error("gone")));
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(manual.delays).not.toContain(250);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("holds a prompt sent before the host connects and sends it once connected", async () => {
		const stack = await startStack();
		let up = false;
		const host = unreachableUntil(stack.transport, () => up);
		const manual = createManualWait();
		const client = stack.makeClient({
			transport: host.transport,
			wait: manual.wait,
		});
		const view = render(<Probe client={client} wait={manual.wait} />);

		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		expect(session().outbox.map((entry) => entry.state)).toEqual(["queued"]);
		expect(host.prompts()).toBe(0);

		up = true;
		await domWaitFor(() => {
			act(() => manual.flush());
			expect(session().connection).toBe("open");
		});
		await domWaitFor(() => expect(session().outbox).toHaveLength(0));
		expect(host.prompts()).toBe(1);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a held outbox waits for sending permission even after the transcript connects", async () => {
		const stack = await startStack();
		let up = false;
		const host = unreachableUntil(stack.transport, () => up);
		const manual = createManualWait();
		const client = stack.makeClient({
			transport: host.transport,
			wait: manual.wait,
		});
		const view = render(<Probe client={client} wait={manual.wait} />);
		act(() => session().sendPrompt([{ type: "text", text: "hello" }]));
		view.rerender(
			<Probe client={client} wait={manual.wait} sendEnabled={false} />,
		);
		up = true;
		await domWaitFor(() => {
			act(() => manual.flush());
			expect(session().connection).toBe("open");
		});
		act(() => session().retryPrompt(session().outbox[0]?.clientId ?? ""));
		expect(host.prompts()).toBe(0);
		expect(session().outbox).toMatchObject([{ state: "queued", attempts: 0 }]);
		view.rerender(<Probe client={client} wait={manual.wait} sendEnabled />);
		await domWaitFor(() => expect(session().outbox).toHaveLength(0));
		expect(host.prompts()).toBe(1);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("while a prompt is being sent, a steer waits its turn and a stop goes at once", async () => {
		const stack = await startStack();
		const calls: string[] = [];
		let accept = () => {};
		const accepted = new Promise<void>((resolve) => {
			accept = resolve;
		});
		const answers: Partial<ChatTransport> = {
			prompt: async (input) => {
				calls.push(`prompt steer=${input.steer?.expectedTurnId ?? "none"}`);
				if (calls.length === 1) await accepted;
				return { itemId: input.commandId, queued: false };
			},
			cancelTurn: async (input) => {
				calls.push(`stop ${input.turnId}`);
			},
		};
		const client = stack.makeClient({
			transport: new Proxy(stack.transport, {
				get: (target, key) =>
					Reflect.get(answers, key) ?? Reflect.get(target, key),
			}),
		});
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().connection).toBe("open"));

		act(() => {
			session().sendPrompt([{ type: "text", text: "first" }]);
			session().sendPrompt([{ type: "text", text: "steer" }], {
				expectedTurnId: "t1",
			});
		});
		await act(() => session().cancelTurn("t1"));
		expect(calls).toEqual(["prompt steer=none", "stop t1"]);

		await act(async () => accept());
		await domWaitFor(() =>
			expect(calls).toEqual([
				"prompt steer=none",
				"stop t1",
				"prompt steer=t1",
			]),
		);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a prompt the host never answers fails after 60 s and releases the next one", async () => {
		const stack = await startStack();
		const manual = createManualWait();
		const sent: string[] = [];
		const prompt: ChatTransport["prompt"] = (input) => {
			sent.push(input.clientId);
			return sent.length === 1
				? new Promise(() => {})
				: Promise.resolve({ itemId: input.commandId, queued: false });
		};
		const client = stack.makeClient({
			transport: new Proxy(stack.transport, {
				get: (target, key) =>
					key === "prompt" ? prompt : Reflect.get(target, key),
			}),
		});
		const view = render(<Probe client={client} wait={manual.wait} />);
		await domWaitFor(() => expect(session().connection).toBe("open"));

		act(() => {
			session().sendPrompt([{ type: "text", text: "hung" }], undefined, "c1");
			session().sendPrompt([{ type: "text", text: "next" }], undefined, "c2");
		});
		expect(sent).toEqual(["c1"]);
		expect(manual.delays.at(-1)).toBe(60_000);

		await act(async () => manual.flush());
		await domWaitFor(() => expect(sent).toEqual(["c1", "c2"]));
		await domWaitFor(() =>
			expect(session().outbox).toMatchObject([
				{ clientId: "c1", state: "failed" },
				{ clientId: "c2", state: "queued" },
			]),
		);
		expect(manual.pendingCount()).toBe(0);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("asks the host to snapshot the worktree for each prompt when told to", async () => {
		const stack = await startStack();
		const asked: (boolean | undefined)[] = [];
		const transport = new Proxy(stack.transport, {
			get: (target, key) =>
				key === "prompt"
					? (input: Parameters<ChatTransport["prompt"]>[0]) => {
							asked.push(input.snapshotWorktree);
							return target.prompt(input);
						}
					: Reflect.get(target, key),
		});
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} snapshotWorktree />);
		await domWaitFor(() => expect(session().status).toBe("ready"));

		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});

		await domWaitFor(() => expect(asked).toEqual([true]));
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("seeds, streams a turn, and clears the outbox on clientId echo", async () => {
		const stack = await startStack();
		const always = createRecordingSink();
		stack.runtime.subscribe(stack.sessionId, { deltas: [] }, always.sink);

		const client = stack.makeClient();
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));

		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		expect(session().outbox).toHaveLength(1);

		await domWaitFor(() => expect(session().outbox).toHaveLength(0));
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);

		const itemKinds = [...session().snapshot.items.values()].map(
			(stored) => stored.item.kind,
		);
		expect(itemKinds).toContain("user_message");
		expect(itemKinds).toContain("agent_message");

		expect(session().snapshot).toEqual(
			reduceMany(emptySnapshot(), always.envelopes),
		);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("reconnects after a drop and converges with a subscriber that never dropped", async () => {
		const stack = await startStack();
		const always = createRecordingSink();
		stack.runtime.subscribe(stack.sessionId, { deltas: [] }, always.sink);

		const manual = createManualWait();
		const client = stack.makeClient({ wait: manual.wait });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		await domWaitFor(() => expect(session().connection).toBe("open"));

		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.turns.size).toBeGreaterThanOrEqual(1),
		);
		act(() => {
			stack.server.openConnections()[0]?.drop();
		});
		expect(session().connection).toBe("closed");

		await waitFor(
			() => stack.runtime.sessions.get(stack.sessionId)?.status === "idle",
		);
		act(() => {
			manual.flush();
		});
		await domWaitFor(() => expect(session().connection).toBe("open"));
		await domWaitFor(() =>
			expect(session().snapshot).toEqual(
				reduceMany(emptySnapshot(), always.envelopes),
			),
		);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("coalesces buffered envelopes into one commit per scheduled frame", async () => {
		const stack = await startStack();
		const scheduler = createManualSchedule();
		const client = stack.makeClient();
		const view = render(
			<Probe client={client} scheduler={scheduler.schedule} />,
		);
		await domWaitFor(() => expect(session().status).toBe("ready"));

		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		await domWaitFor(() => expect(session().outbox).toHaveLength(1));
		await waitFor(
			() => stack.runtime.sessions.get(stack.sessionId)?.status === "idle",
		);
		await waitFor(() => scheduler.pendingCount() === 1);
		expect(session().snapshot.items.size).toBe(0);

		const before = renders;
		act(() => {
			scheduler.flush();
		});
		expect(renders - before).toBe(1);
		expect(session().snapshot.items.size).toBe(2);
		expect(session().snapshot.session?.status).toBe("idle");
		expect(session().outbox).toHaveLength(0);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("loadOlder pages history backwards until exhausted", async () => {
		const stack = await startStack();
		const seedClient = stack.makeClient();
		await seedClient.prompt({
			clientId: "client-1",
			content: [{ type: "text", text: "hello" }],
		});
		await waitFor(
			() => stack.runtime.sessions.get(stack.sessionId)?.status === "idle",
		);

		const client = stack.makeClient({ transport: olderHost(stack.transport) });
		const view = render(<Probe client={client} pageSize={2} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().hasOlder).toBe(true);
		const seededCount = session().snapshot.items.size;

		while (session().hasOlder) {
			await act(async () => {
				await session().loadOlder();
			});
		}
		expect(session().snapshot.items.size).toBeGreaterThanOrEqual(seededCount);
		const full = await client.getItems({});
		if (!full.ok) throw new Error("expected page");
		expect(session().snapshot).toEqual(
			reduceMany(emptySnapshot(), full.envelopes),
		);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("loadOlder reports a request that failed and reads the same page again", async () => {
		const stack = await startStack();
		await stack.makeClient().prompt({
			clientId: "client-1",
			content: [{ type: "text", text: "hello" }],
		});
		await waitFor(
			() => stack.runtime.sessions.get(stack.sessionId)?.status === "idle",
		);

		let offline = true;
		const older = olderHost(stack.transport);
		const transport: ChatTransport = {
			...older,
			getOutline: older.getOutline,
			getSession: (input) => stack.transport.getSession(input),
			getItems: (input) =>
				input.before && offline
					? Promise.reject(new Error("Network request failed"))
					: stack.transport.getItems(input),
		};
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} pageSize={2} />);
		await domWaitFor(() => expect(session().hasOlder).toBe(true));
		const seeded = session().snapshot;

		await act(async () => {
			expect(await session().loadOlder()).toBe(false);
		});
		expect(session().hasOlder).toBe(true);
		expect(session().snapshot).toBe(seeded);

		offline = false;
		await act(async () => {
			expect(await session().loadOlder()).toBe(true);
		});
		expect(session().snapshot).not.toBe(seeded);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("seeds the whole session from the outline, with nothing left to page", async () => {
		const stack = await startStack();
		const seedClient = stack.makeClient();
		for (const text of ["one", "two"]) {
			await seedClient.prompt({
				clientId: randomUUID(),
				content: [{ type: "text", text }],
			});
			await waitFor(
				() => stack.runtime.sessions.get(stack.sessionId)?.status === "idle",
			);
		}

		const client = stack.makeClient();
		const view = render(<Probe client={client} pageSize={1} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		const full = await client.getItems({});
		if (!full.ok) throw new Error("expected page");
		expect(session().hasOlder).toBe(false);
		expect([...session().snapshot.items.keys()]).toEqual([
			...reduceMany(emptySnapshot(), full.envelopes).items.keys(),
		]);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("fills an omitted tool call body on request", async () => {
		const stack = await startStack();
		const client = stack.makeClient({
			transport: withOmittedTool(stack.transport),
		});
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot.items.get("tool-1")?.item).toEqual(OMITTED_TOOL);

		act(() => session().requestItemBodies(["tool-1"]));
		await domWaitFor(() => {
			const tool = session().snapshot.items.get("tool-1")?.item as
				| ToolCall
				| undefined;
			expect(tool?.content).toEqual([{ type: "text", text: "a\nb" }]);
		});
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("keeps events that stream in while a resync fetches the outline", async () => {
		const stack = await startStack();
		let hold: Promise<void> | null = null;
		let release = () => {};
		const transport = new Proxy(stack.transport, {
			get: (target, prop, receiver) =>
				prop === "getOutline"
					? async (input: { sessionId: string }) => {
							const result = await target.getOutline(input);
							if (hold) await hold;
							return result;
						}
					: Reflect.get(target, prop, receiver),
		});
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		act(() => {
			session().sendPrompt([{ type: "text", text: "one" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.items.has("a1")).toBe(true),
		);
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);

		hold = new Promise((resolve) => {
			release = resolve;
		});
		act(() => {
			stack.runtime.subscriptions.publish({
				v: 1,
				sessionId: stack.sessionId,
				ts: Date.now(),
				reset: { reason: "journal_missing" },
			});
		});
		await Bun.sleep(20);
		act(() => {
			session().sendPrompt([{ type: "text", text: "two" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.items.has("a2")).toBe(true),
		);
		act(() => release());
		await domWaitFor(() => expect(session().snapshot.pendingReset).toBeNull());
		await Bun.sleep(20);
		expect(session().snapshot.items.has("a2")).toBe(true);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("resyncs again for a reset that arrives during a resync", async () => {
		const stack = await startStack();
		let outlines = 0;
		let hold: Promise<void> | null = null;
		let release = () => {};
		const transport = new Proxy(stack.transport, {
			get: (target, prop, receiver) =>
				prop === "getOutline"
					? async (input: { sessionId: string }) => {
							outlines += 1;
							const result = await target.getOutline(input);
							if (hold) await hold;
							return result;
						}
					: Reflect.get(target, prop, receiver),
		});
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		const seeded = outlines;

		hold = new Promise((resolve) => {
			release = resolve;
		});
		const reset = () =>
			act(() => {
				stack.runtime.subscriptions.publish({
					v: 1,
					sessionId: stack.sessionId,
					ts: Date.now(),
					reset: { reason: "journal_missing" },
				});
			});
		reset();
		await domWaitFor(() => expect(outlines).toBe(seeded + 1));
		reset();
		hold = null;
		act(() => release());
		await domWaitFor(() => expect(outlines).toBe(seeded + 2));
		await domWaitFor(() => expect(session().snapshot.pendingReset).toBeNull());
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("re-requests a body that was in flight across a resync, and ignores the old answer", async () => {
		const stack = await startStack();
		const requests: string[][] = [];
		const releases: (() => void)[] = [];
		const omitted = withOmittedTool(stack.transport);
		const transport = new Proxy(omitted, {
			get: (target, prop, receiver) =>
				prop === "getItemBodies"
					? async (input: { sessionId: string; itemIds: string[] }) => {
							requests.push(input.itemIds);
							const result = await target.getItemBodies(input);
							await new Promise<void>((resolve) => releases.push(resolve));
							return result;
						}
					: Reflect.get(target, prop, receiver),
		});
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));

		act(() => session().requestItemBodies(["tool-1"]));
		await domWaitFor(() => expect(requests).toHaveLength(1));
		act(() => {
			stack.runtime.subscriptions.publish({
				v: 1,
				sessionId: stack.sessionId,
				ts: Date.now(),
				reset: { reason: "journal_missing" },
			});
		});
		await domWaitFor(() => expect(requests).toEqual([["tool-1"], ["tool-1"]]));
		await domWaitFor(() => expect(releases).toHaveLength(2));
		await act(async () => {
			releases[0]?.();
			await Bun.sleep(5);
		});
		expect(session().snapshot.items.get("tool-1")?.item).toEqual(OMITTED_TOOL);
		act(() => releases[1]?.());
		await domWaitFor(() =>
			expect(session().snapshot.items.get("tool-1")?.item).not.toEqual(
				OMITTED_TOOL,
			),
		);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("retries a failed body request after a backoff", async () => {
		const stack = await startStack();
		let failures = 1;
		const omitted = withOmittedTool(stack.transport);
		const transport = new Proxy(omitted, {
			get: (target, prop, receiver) =>
				prop === "getItemBodies"
					? (input: { sessionId: string; itemIds: string[] }) =>
							failures-- > 0
								? Promise.reject(new Error("offline"))
								: target.getItemBodies(input)
					: Reflect.get(target, prop, receiver),
		});
		const manual = createManualWait();
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} wait={manual.wait} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));

		act(() => session().requestItemBodies(["tool-1"]));
		await domWaitFor(() => expect(manual.pendingCount()).toBeGreaterThan(0));
		act(() => manual.flush());
		await domWaitFor(() => {
			const tool = session().snapshot.items.get("tool-1")?.item as
				| ToolCall
				| undefined;
			expect(tool?.content).toEqual([{ type: "text", text: "a\nb" }]);
		});
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("says when a tool body cannot be read, and reads it on a retry", async () => {
		const stack = await startStack();
		let offline = true;
		const omitted = withOmittedTool(stack.transport);
		const transport = new Proxy(omitted, {
			get: (target, prop, receiver) =>
				prop === "getItemBodies"
					? (input: { sessionId: string; itemIds: string[] }) =>
							offline
								? Promise.reject(new Error("offline"))
								: target.getItemBodies(input)
					: Reflect.get(target, prop, receiver),
		});
		const manual = createManualWait();
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} wait={manual.wait} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));

		act(() => session().requestItemBodies(["tool-1"]));
		await domWaitFor(() => {
			act(() => manual.flush());
			expect(session().itemBodiesStatus).toBe("failed");
		});
		offline = false;
		act(() => session().retryItemBodies());
		await domWaitFor(() =>
			expect(session().snapshot.items.get("tool-1")?.item).toMatchObject({
				content: [{ type: "text", text: "a\nb" }],
			}),
		);
		expect(session().itemBodiesStatus).toBe("ok");
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("auto-resyncs through getItems when the stream resets", async () => {
		const stack = await startStack();
		let getItemsCalls = 0;
		const countingTransport: ChatTransport = {
			createSession: (input) => stack.transport.createSession(input),
			prompt: (input) => stack.transport.prompt(input),
			removeQueuedPrompt: (input) => stack.transport.removeQueuedPrompt(input),
			steerQueuedPrompt: (input) => stack.transport.steerQueuedPrompt(input),
			resumeQueue: (input) => stack.transport.resumeQueue(input),
			cancelTurn: (input) => stack.transport.cancelTurn(input),
			respondToApproval: (input) => stack.transport.respondToApproval(input),
			setMode: (input) => stack.transport.setMode(input),
			setConfigOption: (input) => stack.transport.setConfigOption(input),
			getSession: (input) => stack.transport.getSession(input),
			getQueue: (input) => stack.transport.getQueue(input),
			listSessions: (input) => stack.transport.listSessions(input),
			getItems: (input) => {
				getItemsCalls += 1;
				return stack.transport.getItems(input);
			},
			getOutline: () => Promise.reject(new Error("No procedure found")),
			getItemBodies: (input) => stack.transport.getItemBodies(input),
		};
		const client = stack.makeClient({ transport: countingTransport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));

		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);
		const itemsBefore = session().snapshot.items.size;
		const callsBefore = getItemsCalls;

		act(() => {
			stack.runtime.subscriptions.publish({
				v: 1,
				sessionId: stack.sessionId,
				ts: Date.now(),
				reset: { reason: "journal_missing" },
			});
		});
		await domWaitFor(() => expect(getItemsCalls).toBeGreaterThan(callsBefore));
		await domWaitFor(() => expect(session().snapshot.pendingReset).toBeNull());
		expect(session().snapshot.items.size).toBe(itemsBefore);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("requests the session and its outline together", async () => {
		const stack = await startStack();
		const host = heldUntilReleased(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);

		await domWaitFor(() =>
			expect([...host.requested].sort()).toEqual(["getOutline", "getSession"]),
		);
		host.release();
		await domWaitFor(() => expect(session().status).toBe("ready"));
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("shows the last transcript of a session at once when it mounts again", async () => {
		const stack = await startStack();
		const first = stack.makeClient();
		const firstView = render(<Probe client={first} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);
		const shown = [...session().snapshot.items.keys()];
		firstView.unmount();
		first.close();

		const host = heldUntilReleased(stack.transport);
		const again = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={again} />);
		expect(session().status).toBe("loading");
		expect([...session().snapshot.items.keys()]).toEqual(shown);

		host.release();
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect([...session().snapshot.items.keys()]).toEqual(shown);
		view.unmount();
		again.close();
		await stack.runtime.dispose();
	});

	test("seeds from a prefetched transcript without fetching it again, and streams what follows", async () => {
		const stack = await startStack();
		const writer = stack.makeClient();
		const writerView = render(<Probe client={writer} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);
		const shown = [...session().snapshot.items.keys()];
		writerView.unmount();
		writer.close();
		forgetSnapshot(stack.sessionId);

		const prefetcher = stack.makeClient();
		expect(await prefetchChatSession(prefetcher)).toBe(true);
		prefetcher.close();

		const host = heldUntilReleased(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect([...session().snapshot.items.keys()]).toEqual(shown);
		expect(host.requested).toEqual([]);

		await domWaitFor(() => expect(session().connection).toBe("open"));
		act(() => {
			session().sendPrompt([{ type: "text", text: "again" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.items.size).toBeGreaterThan(shown.length),
		);
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);
		expect(host.requested).toEqual([]);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("streams what happened between the prefetch and the mount, without fetching", async () => {
		const stack = await startStack();
		const writer = stack.makeClient();
		const writerView = render(<Probe client={writer} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);
		const before = session().snapshot.items.size;
		writerView.unmount();
		writer.close();
		forgetSnapshot(stack.sessionId);

		const prefetcher = stack.makeClient();
		expect(await prefetchChatSession(prefetcher)).toBe(true);
		prefetcher.close();

		const outside = stack.makeClient();
		await outside.prompt({
			clientId: randomUUID(),
			content: [{ type: "text", text: "meanwhile" }],
		});
		let latestOutline = await stack.transport.getOutline({
			sessionId: stack.sessionId,
		});
		for (
			let attempt = 0;
			attempt < 200 &&
			!(
				latestOutline.ok &&
				latestOutline.outline.items.length > before &&
				latestOutline.outline.session?.status === "idle"
			);
			attempt++
		) {
			await new Promise((resolve) => setTimeout(resolve, 5));
			latestOutline = await stack.transport.getOutline({
				sessionId: stack.sessionId,
			});
		}
		if (!latestOutline.ok) throw new Error("no outline");
		const meanwhile = latestOutline.outline.items.map(({ item }) => item.id);
		expect(meanwhile.length).toBeGreaterThan(before);
		outside.close();

		const host = heldUntilReleased(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() =>
			expect([...session().snapshot.items.keys()].sort()).toEqual(
				[...meanwhile].sort(),
			),
		);
		expect(host.requested).toEqual([]);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("keeps loaded tool bodies when the fresh outline replaces the cached transcript", async () => {
		const stack = await startStack();
		const transport = withOmittedTool(stack.transport);
		await promptAndSettle(stack, "hello");
		const first = stack.makeClient({ transport });
		const firstView = render(<Probe client={first} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		act(() => session().requestItemBodies(["tool-1"]));
		await domWaitFor(() =>
			expect(session().snapshot.items.get("tool-1")?.item.bodyOmitted).toBe(
				undefined,
			),
		);
		firstView.unmount();
		first.close();

		fallTooFarBehind(stack);
		const host = heldUntilReleased(transport);
		const again = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={again} />);
		host.release();
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot.items.get("tool-1")?.item.bodyOmitted).toBe(
			undefined,
		);
		view.unmount();
		again.close();
		await stack.runtime.dispose();
	});

	test("a first open shows its rows when the outline answers, before the session does", async () => {
		const stack = await startStack();
		await promptAndSettle(stack, "hello");
		const host = recordedReads(stack.transport, { silent: ["getSession"] });
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot).toEqual(await fullSeed(stack));
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a first open on a host that never answers retries after ten seconds", async () => {
		const stack = await startStack();
		const host = recordedReads(stack.transport, {
			silent: ["getOutline", "getSession", "getItems"],
		});
		const clock = createClock();
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} wait={clock.wait} />);
		const outlines = () =>
			host.reads.filter((name) => name === "getOutline").length;

		await clock.advanceTo(9_999);
		expect(session().connection).toBe("connecting");
		await clock.advanceTo(10_000);
		expect(session().connection).toBe("closed");
		expect(outlines()).toBe(1);
		await clock.advanceTo(10_250);
		expect(outlines()).toBe(2);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a caller's read that hangs is aborted at the limit, and the retry asks the caller again", async () => {
		const stack = await openedOnce();
		const host = recordedReads(stack.transport);
		const clock = createClock();
		const client = stack.makeClient({ transport: host.transport });
		const signals: (AbortSignal | undefined)[] = [];
		const readSession: SessionClient["getSession"] = (signal) => {
			signals.push(signal);
			return signals.length === 1 ? new Promise(() => {}) : client.getSession();
		};
		const view = render(
			<Probe client={client} wait={clock.wait} readSession={readSession} />,
		);
		await clock.advanceTo(9_999);
		expect(signals.map((signal) => signal?.aborted)).toEqual([false]);
		await clock.advanceTo(10_000);
		expect(signals.map((signal) => signal?.aborted)).toEqual([true]);
		await clock.advanceTo(10_250);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(signals.map((signal) => signal?.aborted)).toEqual([true, false]);
		expect(host.reads).toEqual(["getSession"]);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test.each([
		{ end: "the limit", reads: 2 },
		{ end: "the host", reads: 1 },
	])("a chat its outline has opened reads the session $reads time(s) when $end ends the first read", async ({
		end,
		reads,
	}) => {
		const stack = await startStack();
		await promptAndSettle(stack, "hello");
		const clock = createClock();
		const client = stack.makeClient();
		const signals: (AbortSignal | undefined)[] = [];
		const first = Promise.withResolvers<never>();
		const readSession: ReadSession = (signal) => {
			signals.push(signal);
			if (signals.length > 1) return client.getSession();
			signal?.addEventListener("abort", () =>
				first.reject(new Error("aborted")),
			);
			return first.promise;
		};
		const view = render(
			<Probe client={client} wait={clock.wait} readSession={readSession} />,
		);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		if (end === "the host") first.reject(new Error("refused"));
		await clock.advanceTo(9_999);
		expect(signals).toHaveLength(1);
		await clock.advanceTo(10_000);
		expect(signals).toHaveLength(reads);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("counts the load tries of the current open", async () => {
		const stack = await openedOnce();
		let online = false;
		const host = unreachableUntil(stack.transport, () => online);
		const reads = recordedReads(host.transport);
		const clock = createClock();
		const client = stack.makeClient({ transport: reads.transport });
		const view = render(<Probe client={client} wait={clock.wait} />);
		await domWaitFor(() => expect(session().connection).toBe("closed"));
		expect(session().loadAttempts).toBe(1);

		online = true;
		await clock.advanceTo(250);
		await domWaitFor(() => expect(session().connection).toBe("open"));
		expect(reads.reads).toEqual(["getSession", "getSession"]);
		expect(session().loadAttempts).toBe(2);

		act(() =>
			stack.runtime.subscriptions.publish({
				v: 1,
				sessionId: stack.sessionId,
				ts: Date.now(),
				reset: { reason: "journal_missing" },
			}),
		);
		await domWaitFor(() => expect(reads.reads).toContain("getOutline"));
		expect(session().loadAttempts).toBe(3);
		view.unmount();
		client.close();

		const prefetcher = stack.makeClient();
		await prefetchChatSession(prefetcher);
		prefetcher.close();
		const again = stack.makeClient();
		const againView = render(<Probe client={again} />);
		await domWaitFor(() => expect(session().connection).toBe("open"));
		expect(session().loadAttempts).toBe(1);

		const other = await startStack();
		const switched = other.makeClient();
		againView.rerender(<Probe client={switched} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().loadAttempts).toBe(1);
		againView.unmount();
		again.close();
		switched.close();
		await stack.runtime.dispose();
		await other.runtime.dispose();
	});

	test("a re-open reads only the events it missed, and ends as a full seed would", async () => {
		const stack = await openedOnce();
		const cached = cachedSnapshot(stack.sessionId);
		if (!cached) throw new Error("not cached");
		cacheSnapshot(stack.sessionId, {
			...cached,
			liveStreams: new Map([["text:a1", "cut off mid"]]),
		});
		await promptAndSettle(stack, "meanwhile");

		const host = recordedReads(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		const seeded = await fullSeed(stack);
		expect(seeded.items.size).toBeGreaterThan(cached.items.size);
		expect(session().snapshot).toEqual(seeded);
		expect(host.reads).toEqual(["getSession", "getItems"]);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a re-open is not ready before the events it missed are applied", async () => {
		const stack = await openedOnce();
		append(stack, agentMessage("missed", "missed"));
		const host = recordedReads(stack.transport, { silent: ["getItems"] });
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(host.reads).toContain("getItems"));
		await act(async () => {});
		expect(session().status).toBe("loading");
		expect(session().connection).toBe("connecting");
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a re-open is ready when all it missed is a subagent's own work, which the host leaves out", async () => {
		const stack = await startStack();
		append(stack, { ...OMITTED_TOOL, id: "task", subagent: true });
		const first = stack.makeClient();
		const firstView = render(<Probe client={first} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		firstView.unmount();
		first.close();
		append(stack, { ...agentMessage("nested", "n"), parentItemId: "task" });

		const host = recordedReads(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot).toEqual(await fullSeed(stack));
		expect(host.reads).toEqual(["getSession", "getItems"]);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a re-open misses nothing the host writes while it catches up", async () => {
		const stack = await openedOnce();
		append(stack, agentMessage("before", "before"));
		const transport = new Proxy(stack.transport, {
			get: (target, prop, receiver) =>
				prop === "getSession"
					? async (input: { sessionId: string }) => {
							const answer = await target.getSession(input);
							append(stack, agentMessage("during", "during"));
							return answer;
						}
					: Reflect.get(target, prop, receiver),
		});
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot).toEqual(await fullSeed(stack));
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a re-open too far behind loads the outline instead", async () => {
		const stack = await openedOnce();
		fallTooFarBehind(stack);
		const host = recordedReads(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot).toEqual(await fullSeed(stack));
		expect(host.reads).toEqual(["getSession", "getOutline"]);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a re-open of a chat whose history was replaced loads the outline", async () => {
		const stack = await openedOnce();
		const cached = cachedSnapshot(stack.sessionId);
		if (!cached?.cursor) throw new Error("not cached");
		cacheSnapshot(stack.sessionId, {
			...cached,
			items: new Map(),
			cursor: { ...cached.cursor, epoch: "replaced" },
		});
		const host = recordedReads(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot).toEqual(await fullSeed(stack));
		expect(host.reads).toEqual(["getSession", "getOutline"]);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a re-open whose missed events cannot be read loads the outline instead", async () => {
		const stack = await openedOnce();
		append(stack, agentMessage("missed", "missed"));
		const transport = new Proxy(stack.transport, {
			get: (target, prop, receiver) =>
				prop === "getItems"
					? async () => ({ ok: false, reset: "epoch_changed" })
					: Reflect.get(target, prop, receiver),
		});
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot).toEqual(await fullSeed(stack));
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a tool body asked for before the chat has loaded is read once", async () => {
		const stack = await startStack();
		const host = recordedReads(withOmittedTool(stack.transport));
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		act(() => session().requestItemBodies(["tool-1"]));
		await domWaitFor(() =>
			expect(session().snapshot.items.get("tool-1")?.item).toMatchObject({
				content: [{ type: "text", text: "a\nb" }],
			}),
		);
		expect(host.reads.filter((name) => name === "getItemBodies")).toHaveLength(
			1,
		);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a transcript with older pages left is loaded again on a re-open", async () => {
		const stack = await startStack();
		await promptAndSettle(stack, "hello");
		for (let open = 0; open < 2; open += 1) {
			const client = stack.makeClient({
				transport: olderHost(stack.transport),
			});
			const view = render(<Probe client={client} pageSize={2} />);
			await domWaitFor(() => expect(session().connection).toBe("open"));
			expect(session().hasOlder).toBe(true);
			view.unmount();
			client.close();
		}
		await stack.runtime.dispose();
	});

	test("a transcript that missed events after a reset is loaded again on a re-open", async () => {
		const stack = await openedOnce();
		const outlineDown = new Proxy(stack.transport, {
			get: (target, prop, receiver) =>
				prop === "getOutline" || prop === "getItems"
					? async () => ({ ok: false, reset: "journal_missing" })
					: Reflect.get(target, prop, receiver),
		});
		const client = stack.makeClient({ transport: outlineDown });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().connection).toBe("open"));
		const publish = (
			event: Parameters<typeof stack.runtime.journal.appendEnvelope>[1],
			send: boolean,
		) => {
			const envelope = stack.runtime.journal.appendEnvelope(
				stack.sessionId,
				event,
			);
			if (send) act(() => stack.runtime.subscriptions.publish(envelope));
		};
		const item = (id: string) => ({
			type: "item" as const,
			item: agentMessage(id, id),
			turnId: "t1",
		});
		publish(item("seen"), true);
		await domWaitFor(() =>
			expect(session().snapshot.items.has("seen")).toBe(true),
		);
		publish(item("missed"), false);
		act(() => {
			stack.runtime.subscriptions.publish({
				v: 1,
				sessionId: stack.sessionId,
				ts: Date.now(),
				reset: { reason: "journal_missing" },
			});
		});
		publish(item("after"), true);
		await domWaitFor(() =>
			expect(session().snapshot.items.has("after")).toBe(true),
		);
		view.unmount();
		client.close();

		const again = stack.makeClient();
		const againView = render(<Probe client={again} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot.items.has("missed")).toBe(true);
		againView.unmount();
		again.close();
		await stack.runtime.dispose();
	});

	test("an app that closes on an open chat keeps all it shows, up to the cursor it shows", async () => {
		const stack = await openedOnce();
		append(stack, agentMessage("missed", "missed"));
		const client = stack.makeClient();
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().connection).toBe("open"));
		expect(savedNow(stack)?.ids).toContain("missed");

		act(() => append(stack, agentMessage("streamed", "streamed")));
		await domWaitFor(() =>
			expect(session().snapshot.items.has("streamed")).toBe(true),
		);
		const { items, cursor } = await fullSeed(stack);
		expect(savedNow(stack)).toEqual({ ids: [...items.keys()], cursor });

		view.unmount();
		client.close();
		expect(savedNow(stack)).toBeUndefined();
		await stack.runtime.dispose();
	});

	test("a chat that closes without its history is not saved", async () => {
		const stack = await startStack();
		await promptAndSettle(stack, "hello");
		const transport = new Proxy(stack.transport, {
			get: (target, prop, receiver) =>
				prop === "getOutline" || prop === "getItems"
					? async () => ({ ok: false, reset: "journal_missing" })
					: Reflect.get(target, prop, receiver),
		});
		const client = stack.makeClient({ transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().connection).toBe("open"));
		act(() => append(stack, agentMessage("streamed", "streamed")));
		await domWaitFor(() =>
			expect(session().snapshot.items.has("streamed")).toBe(true),
		);
		expect(savedNow(stack)).toBeUndefined();
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("after a reset a save has no cursor until an outline asked for since then", async () => {
		const stack = await openedOnce();
		const host = heldOutlines(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().connection).toBe("open"));

		act(() => resetStream(stack));
		await domWaitFor(() => expect(host.held).toHaveLength(1));
		journal(stack, agentMessage("missed", "missed"));
		act(() => {
			resetStream(stack);
			append(stack, agentMessage("after", "after"));
		});
		await domWaitFor(() =>
			expect(session().snapshot.items.has("after")).toBe(true),
		);
		expect(savedNow(stack)?.cursor).toBeNull();

		await act(async () => host.held[0]?.());
		await domWaitFor(() => expect(host.held).toHaveLength(2));
		expect(session().snapshot.items.has("missed")).toBe(false);
		expect(savedNow(stack)?.cursor).toBeNull();

		await act(async () => host.held[1]?.());
		await domWaitFor(() =>
			expect(session().snapshot.items.has("missed")).toBe(true),
		);
		expect(savedNow(stack)?.cursor).toEqual((await fullSeed(stack)).cursor);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("after a reset a page that leaves older events out gives a save no cursor, also when the older pages load", async () => {
		const stack = await openedOnce();
		const client = stack.makeClient({ transport: olderHost(stack.transport) });
		const view = render(<Probe client={client} pageSize={2} />);
		await domWaitFor(() => expect(session().connection).toBe("open"));
		expect(savedNow(stack)?.cursor).not.toBeNull();

		journal(stack, agentMessage("a1", "missed change"));
		journal(stack, agentMessage("new-1", "new"));
		journal(stack, agentMessage("new-2", "new"));
		act(() => resetStream(stack));
		await domWaitFor(() => expect(session().hasOlder).toBe(true));
		while (session().hasOlder) {
			await act(async () => {
				await session().loadOlder();
			});
		}
		expect(savedNow(stack)?.cursor).toBeNull();
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("a stream event older than the outline does not undo what the outline has", async () => {
		const stack = await openedOnce();
		const scheduler = createManualSchedule();
		const client = stack.makeClient();
		const view = render(
			<Probe client={client} scheduler={scheduler.schedule} />,
		);
		await domWaitFor(() => expect(session().connection).toBe("open"));

		append(stack, agentMessage("growing", "old"));
		await waitFor(() => scheduler.pendingCount() === 1);
		journal(stack, agentMessage("growing", "new"));
		act(() => resetStream(stack));
		await domWaitFor(() =>
			expect(session().snapshot.items.has("growing")).toBe(true),
		);
		act(() => scheduler.flush());
		expect(session().snapshot).toEqual(await fullSeed(stack));
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("prefetches under way at the same time, and the chat that mounts, share one read", async () => {
		const stack = await startStack();
		await promptAndSettle(stack, "hello");
		const host = heldUntilReleased(stack.transport);
		const reads = () =>
			host.requested.filter((name) => name === "getOutline").length;
		const client = stack.makeClient({ transport: host.transport });
		const prefetched = Promise.all([
			prefetchChatSession(client),
			prefetchChatSession(client),
		]);
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(host.requested).toContain("getSession"));
		expect(reads()).toBe(1);

		host.release();
		expect(await prefetched).toEqual([true, true]);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().snapshot).toEqual(await fullSeed(stack));
		expect(reads()).toBe(1);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test.each([
		"finished",
		"under way",
	])("a prefetch of a saved chat at the head, %s when it mounts, reads only the session", async (prefetch) => {
		const stack = await openedOnce();
		const host = recordedReads(stack.transport);
		const prefetcher = stack.makeClient({ transport: host.transport });
		const prefetched = prefetchChatSession(prefetcher);
		if (prefetch === "finished") await prefetched;
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(await prefetched).toBe(true);
		expect(host.reads).toEqual(["getSession"]);
		expect(session().snapshot).toEqual(await fullSeed(stack));
		view.unmount();
		client.close();
		prefetcher.close();
		await stack.runtime.dispose();
	});

	test("a chat reads for itself when the prefetch it joined fails", async () => {
		const stack = await startStack();
		await promptAndSettle(stack, "hello");
		const offline = Promise.withResolvers<never>();
		const failing = new Proxy(stack.transport, {
			get: () => () => offline.promise,
		});
		const prefetcher = stack.makeClient({ transport: failing });
		const prefetched = prefetchChatSession(prefetcher);
		const host = recordedReads(stack.transport);
		const client = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={client} />);
		await act(async () => {});
		expect(host.reads).toEqual([]);

		await act(async () => offline.reject(new Error("offline")));
		expect(await prefetched).toBe(false);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(host.reads).toEqual(["getSession", "getOutline"]);
		expect(session().snapshot).toEqual(await fullSeed(stack));
		view.unmount();
		client.close();
		prefetcher.close();
		await stack.runtime.dispose();
	});

	test("a chat read from disk streams from its cursor and loads a tool body when asked", async () => {
		const files = new Map<string, string>();
		setSnapshotStorage({
			read: (id) => files.get(id) ?? null,
			write: (id, _version, encode) => {
				const text = encode();
				if (text !== null) files.set(id, text);
			},
			remove: (id) => files.delete(id),
		});
		const stack = await startStack();
		await promptAndSettle(stack, "hello");
		const transport = withOmittedTool(stack.transport);
		const tool = () =>
			session().snapshot.items.get("tool-1")?.item as ToolCall | undefined;
		const body = [{ type: "text", text: "a\nb" }];
		const open = (host: ChatTransport) => {
			const client = stack.makeClient({ transport: host });
			const view = render(<Probe client={client} />);
			return () => {
				view.unmount();
				client.close();
			};
		};
		try {
			const close = open(transport);
			await domWaitFor(() => expect(session().status).toBe("ready"));
			act(() => session().requestItemBodies(["tool-1"]));
			await domWaitFor(() => expect(tool()?.content).toEqual(body));
			close();
			clearSnapshots();

			const host = recordedReads(transport);
			const closeAgain = open(host.transport);
			expect(tool()?.bodyOmitted).toBe(true);
			act(() => session().requestItemBodies(["tool-1"]));
			await domWaitFor(() => expect(tool()?.content).toEqual(body));
			await domWaitFor(() => expect(session().connection).toBe("open"));
			expect(host.reads).toEqual(["getSession", "getItemBodies"]);
			closeAgain();
		} finally {
			setSnapshotStorage(null);
		}
		await stack.runtime.dispose();
	});

	async function cacheAndFailLoad(
		reset: "session_not_found" | "journal_missing",
	): Promise<number> {
		const stack = await startStack();
		const first = stack.makeClient();
		const firstView = render(<Probe client={first} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);
		await domWaitFor(() =>
			expect(session().snapshot.items.size).toBeGreaterThan(0),
		);
		const cachedItems = session().snapshot.items.size;
		firstView.unmount();
		first.close();

		if (reset === "session_not_found") {
			await discardSession(stack);
		} else {
			breakJournal(stack);
		}
		const answered = heldUntilReleased(stack.transport);
		answered.release();
		const failed = stack.makeClient({ transport: answered.transport });
		const failedView = render(<Probe client={failed} />);
		await domWaitFor(() => expect(answered.requested).toContain("getSession"));
		await domWaitFor(() => expect(session().status).toBe("ready"));
		failedView.unmount();
		failed.close();

		const host = heldUntilReleased(stack.transport);
		const again = stack.makeClient({ transport: host.transport });
		const view = render(<Probe client={again} />);
		const shown = session().snapshot.items.size;
		host.release();
		view.unmount();
		again.close();
		await stack.runtime.dispose();
		expect(cachedItems).toBeGreaterThan(0);
		return shown;
	}

	test("forgets the cached transcript of a session the host no longer has", async () => {
		expect(await cacheAndFailLoad("session_not_found")).toBe(0);
	});

	test("keeps the cached transcript when the journal cannot be read", async () => {
		expect(await cacheAndFailLoad("journal_missing")).toBeGreaterThan(0);
	});

	test("shows the cached transcript and loads the history again while the host cannot read it", async () => {
		const stack = await startStack();
		const first = stack.makeClient();
		const firstView = render(<Probe client={first} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		act(() => {
			session().sendPrompt([{ type: "text", text: "hello" }]);
		});
		await domWaitFor(() =>
			expect(session().snapshot.session?.status).toBe("idle"),
		);
		const cachedItems = session().snapshot.items.size;
		expect(cachedItems).toBeGreaterThan(0);
		firstView.unmount();
		first.close();

		const repair = breakJournal(stack);
		const manual = createManualWait();
		const client = stack.makeClient({ wait: manual.wait });
		const view = render(<Probe client={client} wait={manual.wait} />);

		await domWaitFor(() => expect(session().history).toBe("retrying"));
		expect(session().status).toBe("ready");
		expect(session().snapshot.items.size).toBe(cachedItems);

		repair();
		await domWaitFor(() => {
			act(() => manual.flush());
			expect(session().history).toBe("loaded");
		});
		expect(session().snapshot.items.size).toBe(cachedItems);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("stops asking for an unreadable history once the chat closes", async () => {
		const stack = await startStack();
		const unreadable: ChatTransport = new Proxy(stack.transport, {
			get: (target, prop, receiver) =>
				prop === "getOutline" || prop === "getItems"
					? async () => ({ ok: false, reset: "journal_missing" })
					: Reflect.get(target, prop, receiver),
		});
		const manual = createManualWait();
		const client = stack.makeClient({
			transport: unreadable,
			wait: manual.wait,
		});
		const view = render(<Probe client={client} wait={manual.wait} />);
		await domWaitFor(() => expect(session().history).toBe("retrying"));
		expect(session().snapshot.session?.harness).toBe(FAKE_HARNESS);

		view.unmount();
		client.close();
		act(() => manual.flush());
		expect(manual.pendingCount()).toBe(0);
		await stack.runtime.dispose();
	});

	test("loads the history again when a resync after a stream reset fails", async () => {
		const stack = await startStack();
		let readable = true;
		const flaky: ChatTransport = new Proxy(stack.transport, {
			get: (target, prop, receiver) => {
				if ((prop === "getOutline" || prop === "getItems") && !readable) {
					return async () => ({ ok: false, reset: "journal_missing" });
				}
				return Reflect.get(target, prop, receiver);
			},
		});
		const manual = createManualWait();
		const client = stack.makeClient({ transport: flaky, wait: manual.wait });
		const view = render(<Probe client={client} wait={manual.wait} />);
		await domWaitFor(() => expect(session().status).toBe("ready"));
		expect(session().history).toBe("loaded");

		readable = false;
		act(() => {
			stack.runtime.subscriptions.publish({
				v: 1,
				sessionId: stack.sessionId,
				ts: Date.now(),
				reset: { reason: "journal_missing" },
			});
		});
		await domWaitFor(() => expect(session().history).toBe("retrying"));

		readable = true;
		await domWaitFor(() => {
			act(() => manual.flush());
			expect(session().history).toBe("loaded");
		});
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});

	test("gives up on an unreadable history after a while and loads it when asked again", async () => {
		const stack = await startStack();
		let readable = false;
		let reads = 0;
		const flaky: ChatTransport = new Proxy(stack.transport, {
			get: (target, prop, receiver) => {
				if (prop !== "getOutline" && prop !== "getItems") {
					return Reflect.get(target, prop, receiver);
				}
				return async (input: never) => {
					reads += 1;
					if (!readable) return { ok: false, reset: "journal_missing" };
					return prop === "getOutline"
						? target.getOutline(input)
						: target.getItems(input);
				};
			},
		});
		const manual = createManualWait();
		const client = stack.makeClient({ transport: flaky, wait: manual.wait });
		const view = render(<Probe client={client} wait={manual.wait} />);

		await domWaitFor(() => {
			act(() => manual.flush());
			expect(session().history).toBe("failed");
		});
		const readsWhenFailed = reads;
		for (let i = 0; i < 5; i += 1) act(() => manual.flush());
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(reads).toBe(readsWhenFailed);

		readable = true;
		act(() => session().retryHistory());
		await domWaitFor(() => expect(session().history).toBe("loaded"));
		expect(reads).toBeGreaterThan(readsWhenFailed);
		view.unmount();
		client.close();
		await stack.runtime.dispose();
	});
});

test("a chat subscribes to background steps by default", () => {
	expect(DEFAULT_DELTAS).toContain("background");
});
