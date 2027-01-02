import { describe, expect, test } from "bun:test";
import type { Notice } from "@superset/chat/protocol";
import type { AdapterEvent } from "../../types";
import { FixturePlayer } from "../fixturePlayer";
import { fixtureCwd, loadCodexFixture } from "../fixtures";
import type { CodexTransportHandlers } from "../rpcClient";
import { CodexAdapter, type CodexAdapterOptions } from "./codexAdapter";

const THREAD_ID = "thread-1";
const TURN_ID = "turn-1";

type Harness = {
	adapter: CodexAdapter;
	events: AdapterEvent[];
	sent: Record<string, unknown>[];
	receive(frame: unknown): void;
	exit(code: number): void;
	settle(): Promise<void>;
};

function startAdapter({
	mintId = () => "minted",
	...options
}: Pick<
	CodexAdapterOptions,
	"mintId" | "launch" | "resolveAttachment" | "now"
> = {}): Harness {
	const sent: Record<string, unknown>[] = [];
	const events: AdapterEvent[] = [];
	let handlers: CodexTransportHandlers | null = null;

	const adapter = new CodexAdapter({
		now: () => 1_785_000_000_000,
		...options,
		mintId,
		createTransport: (_options, transportHandlers) => {
			handlers = transportHandlers;
			return {
				send: (line) => {
					const frame = JSON.parse(line) as {
						id?: number;
						method?: string;
					};
					sent.push(frame);
					if (frame.method === "initialize") {
						handlers?.onLine(
							JSON.stringify({
								id: frame.id,
								result: {
									userAgent: "superset-chat-runtime/0.143.0 (Mac OS)",
								},
							}),
						);
						return;
					}
					if (frame.method === "thread/start") {
						handlers?.onLine(
							JSON.stringify({
								id: frame.id,
								result: { thread: { id: THREAD_ID }, model: "gpt-5.5" },
							}),
						);
					}
				},
				close: async () => undefined,
			};
		},
	});

	void (async () => {
		for await (const event of adapter.start({ cwd: "/tmp/workspace" })) {
			events.push(event);
		}
	})();

	return {
		adapter,
		events,
		sent,
		receive: (frame) => handlers?.onLine(JSON.stringify(frame)),
		exit: (code) => handlers?.onExit(code, null),
		settle: async () => {
			for (let index = 0; index < 6; index += 1) {
				await new Promise((resolve) => setTimeout(resolve, 0));
			}
		},
	};
}

function notices(events: AdapterEvent[]): Notice[] {
	return events.flatMap((event) =>
		event.kind === "item" && event.item.kind === "notice"
			? [event.item as Notice]
			: [],
	);
}

describe("codex adapter resilience", () => {
	test("a late tool start cannot reopen a canceled call, but its final result is delivered", async () => {
		const harness = startAdapter();
		await harness.settle();

		const params = {
			threadId: THREAD_ID,
			turnId: TURN_ID,
			item: {
				type: "mcpToolCall",
				id: "call-1",
				server: "chrome-cdp",
				tool: "cdp_list_pages",
				status: "inProgress",
			},
		};
		const start = { method: "item/started", params };
		harness.receive(start);
		harness.receive({
			method: "turn/completed",
			params: {
				threadId: THREAD_ID,
				turn: { id: TURN_ID, status: "interrupted", completedAt: 2 },
			},
		});
		harness.receive(start);
		harness.receive({
			method: "item/completed",
			params: { ...params, item: { ...params.item, status: "completed" } },
		});
		await harness.settle();
		await harness.adapter.dispose();

		const statuses = harness.events.flatMap((event) =>
			event.kind === "item" && event.item.kind === "tool_call"
				? [event.item.status]
				: [],
		);
		expect(statuses).toEqual(["running", "canceled", "completed"]);
	});

	test("an unreadable notification becomes a notice, not a thrown frame", async () => {
		const harness = startAdapter();
		await harness.settle();

		expect(() =>
			harness.receive({
				method: "item/started",
				params: { item: { type: "agentMessage" }, threadId: THREAD_ID },
			}),
		).not.toThrow();
		await harness.settle();

		expect(notices(harness.events).at(-1)).toMatchObject({
			noticeKind: "error",
		});
		expect(
			notices(harness.events).at(-1)?.text?.startsWith("codex item/started"),
		).toBe(true);

		await harness.adapter.dispose();
	});

	test("an unreadable server request is answered so codex is not left waiting", async () => {
		const harness = startAdapter();
		await harness.settle();

		harness.receive({
			id: "srv-1",
			method: "item/commandExecution/requestApproval",
			params: { threadId: THREAD_ID },
		});
		await harness.settle();

		const response = harness.sent.find((frame) => frame.id === "srv-1");
		expect(response).toMatchObject({ error: { code: -32601 } });
		expect(notices(harness.events).at(-1)?.noticeKind).toBe("error");

		await harness.adapter.dispose();
	});

	test("a stream that keeps arriving after a bad frame still maps items", async () => {
		const harness = startAdapter();
		await harness.settle();

		harness.receive({ method: "item/started", params: { nonsense: true } });
		harness.receive({
			method: "item/completed",
			params: {
				item: { type: "agentMessage", id: "msg-1", text: "hello" },
				threadId: THREAD_ID,
				turnId: TURN_ID,
				completedAtMs: 5,
			},
		});
		await harness.settle();

		const messages = harness.events.flatMap((event) =>
			event.kind === "item" && event.item.kind === "agent_message"
				? [event.item]
				: [],
		);
		expect(messages.at(-1)).toMatchObject({ id: "msg-1", text: "hello" });

		await harness.adapter.dispose();
	});
});

describe("codex cancel before the turn is running", () => {
	test("an app-server that exits mid-turn fails the turn", async () => {
		const harness = startAdapter();
		await harness.settle();
		harness.receive({
			method: "turn/started",
			params: {
				threadId: THREAD_ID,
				turn: { id: TURN_ID, status: "inProgress", startedAt: 1 },
			},
		});

		harness.exit(1);
		await harness.settle();

		const turns = harness.events.flatMap((event) =>
			event.kind === "turn" ? [event.turn] : [],
		);
		expect(turns.at(-1)).toMatchObject({
			id: TURN_ID,
			status: "failed",
			error: { kind: "crashed", message: "codex app-server exited (code 1)" },
		});
	});

	test("an exit before the first turn has a valid notice turn id", async () => {
		const harness = startAdapter();
		await harness.settle();
		harness.adapter.prompt([{ type: "text", text: "go" }]);
		harness.exit(1);
		await harness.settle();

		expect(harness.events).toContainEqual(
			expect.objectContaining({
				kind: "item",
				turnId: "minted",
				item: expect.objectContaining({
					kind: "notice",
					text: "codex app-server exited (code 1)",
				}),
			}),
		);
	});

	test("a refused first turn/start reports its error on the turn that failed", async () => {
		let id = 0;
		const harness = startAdapter({ mintId: () => String(++id) });
		await harness.settle();
		harness.adapter.prompt([{ type: "text", text: "go" }]);
		const start = harness.sent.find((frame) => frame.method === "turn/start");
		harness.receive({
			id: start?.id,
			error: { code: -32603, message: "refused" },
		});
		await harness.settle();

		const failed = harness.events.find((event) => event.kind === "turn");
		const notice = harness.events.find(
			(event) => event.kind === "item" && event.item.kind === "notice",
		);
		expect(failed?.turn.status).toBe("failed");
		expect(notice).toMatchObject({
			turnId: failed?.turn.id,
			item: { text: "turn/start: refused" },
		});
	});

	test("a cancel raced against turn/start is applied when the turn appears", async () => {
		const harness = startAdapter();
		await harness.settle();

		harness.adapter.prompt([{ type: "text", text: "go" }]);
		await harness.settle();
		expect(harness.sent.some((frame) => frame.method === "turn/start")).toBe(
			true,
		);

		harness.adapter.cancelTurn();
		expect(
			harness.sent.some((frame) => frame.method === "turn/interrupt"),
		).toBe(false);

		harness.receive({
			method: "turn/started",
			params: {
				threadId: THREAD_ID,
				turn: { id: TURN_ID, status: "inProgress", startedAt: 1 },
			},
		});

		const interrupt = harness.sent.find(
			(frame) => frame.method === "turn/interrupt",
		);
		expect(interrupt).toMatchObject({
			params: { threadId: THREAD_ID, turnId: TURN_ID },
		});

		await harness.adapter.dispose();
	});

	test("Stop during startup drops the queued input and leaves the next prompt alone", async () => {
		const launch = Promise.withResolvers<void>();
		const harness = startAdapter({
			launch: async () => {
				await launch.promise;
				return {};
			},
		});
		harness.adapter.prompt([{ type: "text", text: "go" }]);
		harness.adapter.cancelTurn();
		harness.adapter.cancelTurn();
		launch.resolve();
		await harness.settle();
		expect(harness.sent.some((frame) => frame.method === "turn/start")).toBe(
			false,
		);
		expect(
			harness.events.flatMap((e) => (e.kind === "turn" ? [e.turn.status] : [])),
		).toEqual(["running", "interrupted"]);
		harness.adapter.prompt([{ type: "text", text: "next" }]);
		harness.receive({
			method: "turn/started",
			params: {
				threadId: THREAD_ID,
				turn: { id: TURN_ID, status: "inProgress" },
			},
		});
		expect(harness.sent.at(-1)?.method).toBe("turn/start");
		await harness.adapter.dispose();
	});

	test("a same-second reply sorts after a local Stop even when Codex rounds its timestamps", async () => {
		const harness = startAdapter({ now: () => 1_785_000_000_477 });
		harness.adapter.prompt([{ type: "text", text: "stop" }]);
		harness.adapter.cancelTurn();
		await harness.settle();
		harness.adapter.prompt([{ type: "text", text: "next" }]);
		harness.receive(lifecycle(TURN_ID, "inProgress"));
		harness.receive({
			method: "turn/completed",
			params: {
				threadId: THREAD_ID,
				turn: {
					id: TURN_ID,
					status: "completed",
					startedAt: 1_785_000_000,
					completedAt: 1_785_000_000,
				},
			},
		});
		await harness.settle();
		const turns = harness.events.flatMap((e) =>
			e.kind === "turn" ? [e.turn] : [],
		);
		expect(turns.map((t) => t.status)).toEqual([
			"running",
			"interrupted",
			"running",
			"completed",
		]);
		const [stopped, reply] = turns.filter((t) => t.status !== "running");
		if (!stopped || !reply) throw new Error("Missing turns");
		expect(reply.startedAtMs).toBeGreaterThan(stopped.startedAtMs);
		expect(reply.completedAtMs).toBeGreaterThanOrEqual(reply.startedAtMs);
		await harness.adapter.dispose();
	});

	test("Stop drops a resolving attachment without holding up the next prompt", async () => {
		const read = Promise.withResolvers<null>();
		const harness = startAdapter({ resolveAttachment: () => read.promise });
		await harness.settle();
		harness.adapter.prompt([
			{
				type: "attachment",
				attachmentId: "a",
				name: "shot.png",
				mimeType: "image/png",
			},
		]);
		harness.adapter.cancelTurn();
		harness.adapter.prompt([{ type: "text", text: "next" }]);
		await harness.settle();
		expect(harness.sent.at(-1)).toMatchObject({
			method: "turn/start",
			params: { input: [{ text: "next" }] },
		});
		read.resolve(null);
		await harness.settle();
		expect(
			harness.sent.filter((frame) => frame.method === "turn/start"),
		).toHaveLength(1);
		expect(
			harness.events.flatMap((e) => (e.kind === "turn" ? [e.turn.status] : [])),
		).toEqual(["running", "interrupted"]);
		await harness.adapter.dispose();
	});

	function usageUpdate(turnId: string, inputTokens: number) {
		const last = {
			totalTokens: inputTokens + 2,
			inputTokens,
			cachedInputTokens: 0,
			outputTokens: 2,
		};
		return {
			method: "thread/tokenUsage/updated",
			params: {
				threadId: THREAD_ID,
				turnId,
				tokenUsage: {
					total: { ...last, totalTokens: 100 + last.totalTokens },
					last,
					modelContextWindow: 1000,
				},
			},
		};
	}

	function lifecycle(id: string, status: "inProgress" | "completed") {
		return {
			method: status === "inProgress" ? "turn/started" : "turn/completed",
			params: { threadId: THREAD_ID, turn: { id, status } },
		};
	}

	test("late usage updates the settled turn without clearing a Stop racing turn/start", async () => {
		const harness = startAdapter();
		await harness.settle();
		harness.receive(lifecycle("old", "completed"));
		harness.adapter.prompt([{ type: "text", text: "next" }]);
		harness.adapter.cancelTurn();
		harness.receive(usageUpdate("old", 12));
		harness.receive(lifecycle(TURN_ID, "inProgress"));
		expect(harness.sent.at(-1)).toMatchObject({
			method: "turn/interrupt",
			params: { turnId: TURN_ID },
		});
		await harness.settle();
		const turns = harness.events.flatMap((event) =>
			event.kind === "turn" ? [event.turn] : [],
		);
		expect(turns.at(-2)).toMatchObject({
			id: "old",
			usage: { inputTokens: 12, contextUsed: 114, contextSize: 1000 },
		});
		expect(turns.at(-1)?.id).toBe(TURN_ID);
		expect(turns.at(-1)?.usage).toBeUndefined();
		await harness.adapter.dispose();
	});

	for (const timing of ["before", "after"]) {
		test(`the new turn keeps its own usage reported ${timing} turn/started despite a late update`, async () => {
			const harness = startAdapter();
			await harness.settle();
			harness.receive(lifecycle("old", "completed"));
			harness.adapter.prompt([{ type: "text", text: "next" }]);
			if (timing === "after") harness.receive(lifecycle(TURN_ID, "inProgress"));
			harness.receive(usageUpdate(TURN_ID, 50));
			harness.receive(usageUpdate("old", 12));
			if (timing === "before")
				harness.receive(lifecycle(TURN_ID, "inProgress"));
			harness.receive(lifecycle(TURN_ID, "completed"));
			await harness.settle();
			expect(
				harness.events
					.filter((event) => event.kind === "turn" && event.turn.id === "old")
					.at(-1),
			).toMatchObject({
				turn: {
					status: "completed",
					usage: { inputTokens: 12, contextUsed: 114, contextSize: 1000 },
				},
			});
			expect(harness.events.at(-1)).toMatchObject({
				kind: "turn",
				turn: {
					id: TURN_ID,
					status: "completed",
					usage: { inputTokens: 50, contextUsed: 152, contextSize: 1000 },
				},
			});
			await harness.adapter.dispose();
		});
	}

	test("a cancel with no turn in flight is not held against the next turn", async () => {
		const harness = startAdapter();
		await harness.settle();

		harness.adapter.cancelTurn();
		harness.adapter.prompt([{ type: "text", text: "go" }]);
		await harness.settle();

		harness.receive({
			method: "turn/started",
			params: {
				threadId: THREAD_ID,
				turn: { id: TURN_ID, status: "inProgress", startedAt: 1 },
			},
		});

		expect(
			harness.sent.some((frame) => frame.method === "turn/interrupt"),
		).toBe(false);

		await harness.adapter.dispose();
	});

	test("a cancel after the turn already settled is dropped", async () => {
		const harness = startAdapter();
		await harness.settle();

		harness.adapter.prompt([{ type: "text", text: "go" }]);
		await harness.settle();
		harness.receive({
			method: "turn/completed",
			params: {
				threadId: THREAD_ID,
				turn: {
					id: TURN_ID,
					status: "completed",
					startedAt: 1,
					completedAt: 2,
				},
			},
		});

		harness.adapter.cancelTurn();
		expect(
			harness.sent.some((frame) => frame.method === "turn/interrupt"),
		).toBe(false);

		await harness.adapter.dispose();
	});
});

describe("codex fixtures still map after the guards", () => {
	test("the command fixture is unchanged by the dispatch wrapper", async () => {
		const frames = loadCodexFixture("command");
		const player = new FixturePlayer(frames);
		const adapter = new CodexAdapter({
			createTransport: (_options, handlers) => player.transport(handlers),
		});
		const events: AdapterEvent[] = [];
		const pump = (async () => {
			for await (const event of adapter.start({ cwd: fixtureCwd(frames) })) {
				events.push(event);
			}
		})();
		adapter.prompt([{ type: "text", text: "fixture prompt" }]);

		const deadline = Date.now() + 5000;
		while (!player.exhausted) {
			if (Date.now() > deadline) throw new Error("fixture stalled");
			await new Promise((resolve) => setTimeout(resolve, 1));
		}
		await new Promise((resolve) => setTimeout(resolve, 10));
		await adapter.dispose();
		await pump;

		expect(notices(events)).toEqual([]);
		const calls = events.flatMap((event) =>
			event.kind === "item" && event.item.kind === "tool_call"
				? [event.item]
				: [],
		);
		expect(calls.at(-1)).toMatchObject({ status: "completed" });
	});
});
