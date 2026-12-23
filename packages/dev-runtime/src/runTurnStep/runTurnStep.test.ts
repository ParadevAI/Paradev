import { afterAll, describe, expect, test } from "bun:test";
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	packPluginBundle,
	unpackPluginBundle,
} from "@superset/shared/plugins/bundle";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { type HostClient, ModelRuntime } from "@superset_sh/harness/embed";
import {
	type FauxResponseStep,
	fauxAssistantMessage,
	fauxProvider,
	fauxText,
	fauxToolCall,
} from "@superset_sh/harness/embed/ai";
import { Type } from "typebox";
import {
	cardOpenText,
	cardShownText,
	HELPER_NO_CARD,
	helperConnectText,
	nobodyToConnectText,
} from "../apps/index.ts";
import type { BackgroundHost } from "../background/index.ts";
import { createBoxClient } from "../boxClient/index.ts";
import { buildDevDefinition } from "../definition/index.ts";
import { localBox } from "../localBox/index.ts";
import {
	type AppendInput,
	isFresh,
	type SessionLog,
	type TranscriptRow,
} from "../sessionLog/index.ts";
import { buildSkillIndex, createSkillStore } from "../skills/index.ts";
import { AGENT_TYPES } from "../subagents/index.ts";
import {
	DAILY_LIMIT_MESSAGE,
	type ModelUsage,
	RESUME_TEXT,
	runTurnStep,
	type StepChatActions,
	type TurnStepInput,
} from "./runTurnStep.ts";

const root = mkdtempSync(join(tmpdir(), "run-turn-step-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const SESSION_ID = "0b6c1f7e-3a52-4d0e-9a51-8f1f6d6b2c11";

const noBackground: BackgroundHost = {
	start: async () => true,
	stop: async () => undefined,
	get: async () => undefined,
	inChat: async () => [],
	running: async () => 0,
};

function memoryLog(
	options: {
		failOnce?: (input: AppendInput) => boolean;
		/** Fails every append it matches: the log is down for them. */
		down?: (input: AppendInput) => boolean;
	} = {},
) {
	const rows: TranscriptRow[] = [];
	const appends: AppendInput[] = [];
	const keys = new Set<string>();
	let failed = false;
	const log: SessionLog = {
		read: async () => rows.map((row) => ({ ...row })),
		async append(input) {
			if (options.down?.(input)) throw new Error("the session log is down");
			if (!failed && options.failOnce?.(input)) {
				failed = true;
				throw new Error("the session log is down");
			}
			if (keys.has(input.stepKey)) return { duplicate: true };
			keys.add(input.stepKey);
			appends.push(input);
			for (const entry of input.transcript ?? [])
				rows.push({ seq: rows.length + 1, stepKey: input.stepKey, entry });
			return { duplicate: false };
		},
	};
	return { log, rows, appends };
}

/** The log goes down for the rest of attempt 0 at its first batch with a tool result: that attempt's later entries are lost. */
function firstAttemptFromToolResult() {
	let down = false;
	return (input: AppendInput) => {
		if (!input.stepKey.startsWith("turn-1:0:0:")) return false;
		down ||= (input.transcript ?? []).some(
			(entry) =>
				(entry as { message?: { role: string } }).message?.role ===
				"toolResult",
		);
		return down;
	};
}

function fakeChat(
	card: "posted" | "open" = "posted",
	switchOn: "on" | "posted" | "open" = "posted",
) {
	const replies: string[] = [];
	const posted = new Map<string, string>();
	const questions = {
		asked: [] as string[],
		waits: 0,
		released: [] as string[],
	};
	const connects: PluginConnectRequest[] = [];
	const switchOns: { plugin: string; label: string }[] = [];
	const actions: StepChatActions = {
		reply: async (text, _replyTo, toolCallId) => {
			replies.push(text);
			if (toolCallId) posted.set(toolCallId, `m-${replies.length}`);
		},
		findByToolCall: async (toolCallId) => {
			const messageId = posted.get(toolCallId);
			return messageId ? { messageId } : null;
		},
		sendUpdate: async () => {},
		connect: async (request) => {
			connects.push(request);
			return card;
		},
		switchOn: async (plugin) => {
			switchOns.push(plugin);
			return switchOn;
		},
		questions: {
			ask: async (card) => {
				questions.asked.push(card.title);
				return { id: "q-1" };
			},
			wait: async () => {
				questions.waits++;
				return { status: "open" };
			},
			release: async (id) => {
				questions.released.push(id);
				return { status: "open" };
			},
			cancel: async () => {},
			notify: async () => {},
		},
	};
	return { actions, replies, questions, connects, switchOns };
}

/** A box that answers every call from memory and records it. */
function fakeBox() {
	const calls: { method: string; params: Record<string, unknown> }[] = [];
	const record =
		<T>(method: string, answer: (params: Record<string, unknown>) => T) =>
		async (params: unknown) => {
			calls.push({ method, params: params as Record<string, unknown> });
			return answer(params as Record<string, unknown>);
		};
	const box: HostClient = {
		exec: record("exec", () => ({
			jobId: "j_1",
			status: "running" as const,
			pid: 7,
			logPath: "",
		})),
		output: record("output", (params) => ({
			jobId: "j_1",
			status: "done" as const,
			chunk: "a.txt\n".slice(Number(params.fromOffset)),
			nextOffset: 6,
			exitCode: 0,
			matched: false,
			logPath: "",
		})),
		kill: record("kill", () => ({ status: "killed" as const })),
		list: record("list", () => []),
		readFile: record("readFile", () => ({
			base64: Buffer.from("hello\n").toString("base64"),
			size: 6,
		})),
		writeFile: record("writeFile", () => ({ size: 6 })),
		stat: record("stat", (params) => ({
			exists: true as const,
			isFile: String(params.path).endsWith(".txt"),
			isDirectory: !String(params.path).endsWith(".txt"),
			size: 6,
			mtimeMs: 0,
		})),
		readdir: record("readdir", () => [{ name: "a.txt", isDirectory: false }]),
		mkdir: record("mkdir", () => ({ ok: true as const })),
		features: async () => new Set(["env", "notify", "list"] as const),
	};
	return { box, calls };
}

/** The box client over a local box, with `cwd` as the Dev's folder. */
function localClient(cwd: string, opts: { maxReadBytes?: number } = {}) {
	const local = localBox({ root: mkdtempSync(join(root, "local-")) });
	return createBoxClient({
		box: async () => local.commands,
		dirs: { ...local.dirs, agent: cwd },
		...opts,
	});
}

async function scriptedModel(responses: FauxResponseStep[]) {
	const runtime = await ModelRuntime.create({
		authPath: join(root, "auth.json"),
		modelsPath: null,
		refreshOnCreate: false,
	});
	const faux = fauxProvider();
	faux.setResponses(responses);
	runtime.registerNativeProvider(faux.provider);
	return { runtime, model: faux.getModel(), faux };
}

const contextText = (context: { messages: unknown[] }) =>
	JSON.stringify(context.messages);

function definition(boxCwd: string, dailyTokens = 1_000) {
	const built = buildDevDefinition({
		devId: "dev-1",
		chatId: "chat-1",
		dev: { kind: "personal", name: "Juniper", description: "" },
		groupName: null,
		ownerName: "Alice",
		ownerOneToOne: true,
		devAsk: false,
		apps: [],
		skills: [],
		dailyTokens,
	});
	return {
		...built,
		instructions: { ...built.instructions, agentDir: boxCwd },
	};
}

function stepInput(
	overrides: Partial<TurnStepInput> &
		Pick<TurnStepInput, "sessionLog" | "box" | "model">,
	turn: Partial<TurnStepInput["turn"]> = {},
): TurnStepInput {
	return {
		turn: {
			id: "turn-1",
			step: 0,
			attempt: 0,
			input: "## New message\nHello",
			startedAtMs: 1_000,
			...turn,
		},
		session: { id: SESSION_ID },
		definition: definition("/agent"),
		prompt: { preamble: () => "You are Juniper.", sections: () => [] },
		...overrides,
	};
}

describe("runTurnStep", () => {
	test("a reply turn ends done, with the reply posted and the turn's end in the log", async () => {
		const { log, appends, rows } = memoryLog();
		const { box, calls } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("reply", { text: "Hi Alice" })], {
				stopReason: "toolUse",
			}),
			fauxAssistantMessage("Said hi."),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
			}),
		);
		expect(result).toMatchObject({ state: "done", answer: "Said hi." });
		expect(chat.replies).toEqual(["Hi Alice"]);
		expect(calls).toEqual([]);
		expect(appends[0]?.turnStart).toEqual({ startedAtMs: 1_000 });
		expect(appends.at(-1)?.turnEnd).toMatchObject({
			id: "turn-1",
			status: "completed",
		});
		const roles = rows.map(
			(row) => (row.entry as { message?: { role: string } }).message?.role,
		);
		expect(roles.filter(Boolean)).toEqual([
			"system",
			"user",
			"assistant",
			"toolResult",
			"assistant",
		]);
	});

	test("a 1 ms budget ends the step after one tool round as continue, and the next step goes on", async () => {
		const { log, appends } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("ls", {})], { stopReason: "toolUse" }),
			(context) => {
				expect(contextText(context)).toContain(RESUME_TEXT);
				return fauxAssistantMessage([fauxToolCall("reply", { text: "Done" })], {
					stopReason: "toolUse",
				});
			},
			fauxAssistantMessage(""),
		]);
		let clock = 0;
		const first = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				budgetMs: 1,
				now: () => clock++,
			}),
		);
		expect(first.state).toBe("continue");
		expect(chat.replies).toEqual([]);
		expect(appends.some((append) => append.turnEnd)).toBe(false);

		const second = await runTurnStep(
			stepInput(
				{ sessionLog: log, box, chatActions: chat.actions, model },
				{ step: 1 },
			),
		);
		expect(second.state).toBe("done");
		expect(chat.replies).toEqual(["Done"]);
	});

	test("a model request still running past the budget and its room is stopped, and the step ends as continue", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("ls", {})], { stopReason: "toolUse" }),
			(_context, options) =>
				new Promise((_resolve, reject) =>
					options?.signal?.addEventListener("abort", () =>
						reject(new Error("aborted")),
					),
				),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				budgetMs: 1,
				requestRoomMs: 5,
				now: () => 0,
			}),
		);
		expect(result.state).toBe("continue");
		expect(chat.replies).toEqual([]);
	});

	test("a step past its time that started an agent kept in the turn still waits for it", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const model = await scriptedModel([
			fauxAssistantMessage(
				[
					fauxToolCall("agent", {
						description: "the rent",
						prompt: "Find the rent",
						run_in_background: false,
					}),
					fauxToolCall("ls", {}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("not asked"),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box: {
					...box,
					readdir: async () => {
						await new Promise((resolve) => setTimeout(resolve, 50));
						return [];
					},
				},
				subagents: {
					start: async () => ({ id: "helper-1" }),
					message: async () => "queued",
				},
				background: noBackground,
				model,
				budgetMs: 1,
				requestRoomMs: 5,
			}),
		);
		expect(result).toMatchObject({ state: "waiting", waiting: ["helper-1"] });
	});

	test("a step that throws after a command ran, retried, runs the command once", async () => {
		const boxCwd = mkdtempSync(join(root, "box-"));
		const box = localClient(boxCwd);
		const { log } = memoryLog({ down: firstAttemptFromToolResult() });
		const chat = fakeChat();
		let note = "";
		const model = await scriptedModel([
			fauxAssistantMessage(
				[fauxToolCall("bash", { command: "echo ran >> count.txt" })],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage([fauxToolCall("reply", { text: "Lost" })], {
				stopReason: "toolUse",
			}),
			(context) => {
				note = contextText(context);
				return fauxAssistantMessage(
					[fauxToolCall("reply", { text: "It ran" })],
					{ stopReason: "toolUse" },
				);
			},
			fauxAssistantMessage(""),
		]);
		const input = stepInput({
			sessionLog: log,
			box,
			chatActions: chat.actions,
			model,
			definition: definition(boxCwd),
		});
		await expect(runTurnStep(input)).rejects.toThrow("the session log is down");
		const retried = await runTurnStep({
			...input,
			turn: { ...input.turn, attempt: 1 },
		});
		expect(retried.state).toBe("done");
		expect(note).toContain("done, exit code 0");
		expect(chat.replies).toEqual(["It ran"]);
		expect(readFileSync(join(boxCwd, "count.txt"), "utf8")).toBe("ran\n");
	});

	test("a step that stopped before the model answered, retried, sends the person's message again", async () => {
		const { log, rows, appends } = memoryLog({
			down: (input) =>
				input.stepKey.startsWith("turn-1:0:0:") && !input.turnStart,
		});
		const { box } = fakeBox();
		const chat = fakeChat();
		let seen = "";
		const model = await scriptedModel([
			fauxAssistantMessage("Lost."),
			(context) => {
				seen = contextText(context);
				return fauxAssistantMessage("");
			},
		]);
		const input = stepInput({
			sessionLog: log,
			box,
			chatActions: chat.actions,
			model,
		});
		await expect(runTurnStep(input)).rejects.toThrow("the session log is down");
		expect(rows.length).toBeGreaterThan(0);
		expect(isFresh(rows)).toBe(true);
		const retried = await runTurnStep({
			...input,
			turn: { ...input.turn, attempt: 1 },
		});
		expect(retried.state).toBe("done");
		expect(seen).toContain(JSON.stringify("## New message\nHello"));
		expect(seen).not.toContain(RESUME_TEXT);
		expect(appends.filter((append) => append.turnStart)).toHaveLength(1);
	});

	test("a background command a stopped step started, not recorded yet, is recorded on retry and not waited for", async () => {
		const boxCwd = mkdtempSync(join(root, "box-"));
		const box = localClient(boxCwd);
		const recorded: string[] = [];
		const { log } = memoryLog({ down: firstAttemptFromToolResult() });
		let note = "";
		const model = await scriptedModel([
			fauxAssistantMessage(
				[
					fauxToolCall("bash", {
						command: "sleep 30",
						run_in_background: true,
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("Lost."),
			(context) => {
				note = contextText(context);
				return fauxAssistantMessage("It runs.");
			},
		]);
		let records = false;
		const input = stepInput({
			sessionLog: log,
			box,
			model,
			definition: definition(boxCwd),
			background: {
				...noBackground,
				start: async (record) => {
					if (records) recorded.push(record.id);
					return true;
				},
			},
		});
		await expect(runTurnStep(input)).rejects.toThrow("the session log is down");
		records = true;
		const retried = await runTurnStep({
			...input,
			turn: { ...input.turn, attempt: 1 },
		});
		const [job] = await box.list!({ sessionId: SESSION_ID });
		await box.kill({ sessionId: SESSION_ID, jobId: job!.jobId });
		expect(retried).toMatchObject({ state: "done", answer: "It runs." });
		expect(recorded).toEqual([job!.jobId]);
		expect(note).toContain(`runs in the background with ID ${job!.jobId}`);
	});

	test("a reply cut off by a throw is answered posted on retry, and not posted twice", async () => {
		const { log } = memoryLog({ down: firstAttemptFromToolResult() });
		const { box } = fakeBox();
		const chat = fakeChat();
		let note = "";
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("reply", { text: "Hi" })], {
				stopReason: "toolUse",
			}),
			fauxAssistantMessage(""),
			(context) => {
				note = contextText(context);
				return fauxAssistantMessage("");
			},
		]);
		const input = stepInput({
			sessionLog: log,
			box,
			chatActions: chat.actions,
			model,
		});
		await expect(runTurnStep(input)).rejects.toThrow("the session log is down");
		const retried = await runTurnStep({
			...input,
			turn: { ...input.turn, attempt: 1 },
		});
		expect(retried.state).toBe("done");
		expect(note).toContain("it was posted (message m-1)");
		expect(chat.replies).toEqual(["Hi"]);
	});

	test("a message to a thread cut off by a throw is finished on retry, and the note says who acts on it", async () => {
		const { log } = memoryLog({ down: firstAttemptFromToolResult() });
		const { box } = fakeBox();
		const calls: string[] = [];
		const sent = {
			thread: {
				id: "3f2a81c0-0000-4000-8000-000000000000",
				title: "Pay the rent",
				state: "waiting" as const,
				about: "started by you",
				lastActiveAt: "2026-12-22T09:14:00.000Z",
				link: "https://app.test/chats/c1/threads/3f2a81c0",
			},
			actedOnBy: "you",
			closedQuestions: [],
		};
		const unused = async () => {
			throw new Error("not called");
		};
		let note = "";
		const input = stepInput({
			sessionLog: log,
			box,
			chatActions: {
				...fakeChat().actions,
				threads: {
					list: unused,
					read: unused,
					start: unused,
					stop: unused,
					send: async (_id, _text, toolCallId) => {
						calls.push(`send ${toolCallId}`);
						return sent;
					},
					resume: async (toolCallId) => {
						calls.push(`resume ${toolCallId}`);
						return sent;
					},
				},
			},
			model: await scriptedModel([
				fauxAssistantMessage(
					[
						fauxToolCall(
							"threads",
							{ action: "send", id: "3f2a81c0", message: "Pay it" },
							{ id: "c1" },
						),
					],
					{ stopReason: "toolUse" },
				),
				fauxAssistantMessage(""),
				(context) => {
					note = contextText(context);
					return fauxAssistantMessage("");
				},
			]),
		});
		await expect(runTurnStep(input)).rejects.toThrow("the session log is down");
		await runTurnStep({ ...input, turn: { ...input.turn, attempt: 1 } });
		expect(calls).toEqual(["send c1", "resume c1"]);
		expect(note).toContain("Its message is in 3f2a81c0  Pay the rent");
		expect(note).toContain("You act on it there");
		expect(note).toContain("Do not send it or start the thread again");
	});

	test("a retried step after a wait sends the helpers' results once", async () => {
		const RESULTS = "## Your agents finished\nThe audit found 3 bugs.";
		let failNext = false;
		const { log } = memoryLog({
			failOnce: (input) =>
				failNext &&
				(input.transcript ?? []).some(
					(entry) =>
						(entry as { message?: { role: string } }).message?.role ===
						"toolResult",
				),
		});
		const { box } = fakeBox();
		const chat = fakeChat();
		let seen = "";
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("ls", {})], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxToolCall("ls", {})], { stopReason: "toolUse" }),
			fauxAssistantMessage(""),
			(context) => {
				seen = contextText(context);
				return fauxAssistantMessage("");
			},
		]);
		let clock = 0;
		const first = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				budgetMs: 1,
				now: () => clock++,
			}),
		);
		expect(first.state).toBe("continue");
		failNext = true;
		const waited = stepInput(
			{ sessionLog: log, box, chatActions: chat.actions, model },
			{ step: 1, resumeInput: RESULTS },
		);
		await expect(runTurnStep(waited)).rejects.toThrow(
			"the session log is down",
		);
		const retried = await runTurnStep({
			...waited,
			turn: { ...waited.turn, attempt: 1 },
		});
		expect(retried.state).toBe("done");
		expect(seen.split("The audit found 3 bugs.").length - 1).toBe(1);
		expect(seen).toContain(RESUME_TEXT);
	});

	test("a step offers no sketch tool", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		let offered = "";
		const model = await scriptedModel([
			(context) => {
				offered = contextText(context);
				return fauxAssistantMessage("");
			},
		]);
		await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
			}),
		);
		expect(offered).toContain('"name":"reply"');
		expect(offered).toContain("Posts the card and ends your turn");
		expect(offered).not.toContain("Waits about a minute");
		expect(offered).not.toContain('"name":"sketch"');
	});

	test("another Dev's question offers no chat tools: its final message is the answer", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		let offered = "";
		const model = await scriptedModel([
			(context) => {
				offered = contextText(context);
				return fauxAssistantMessage("Rent is 1200.");
			},
		]);
		const result = await runTurnStep(
			stepInput(
				{ sessionLog: log, box, chatActions: chat.actions, model },
				{ input: "## Question from Juno\nWhat is the rent?", kind: "ask" },
			),
		);
		expect(result).toMatchObject({ state: "done", answer: "Rent is 1200." });
		for (const name of ["reply", "send_update", "question"])
			expect(offered).not.toContain(`"name":"${name}"`);
	});

	test("a Dev's step and another Dev's question offer search_chats and read_chat_around; a helper's step doesn't", async () => {
		const chatSearch = {
			search: async () => ({ hits: [], next: null }),
			around: async () => ({ chat: "", messages: [] }),
		};
		const offeredIn = async (extra: Partial<TurnStepInput>, kind?: "ask") => {
			const { log } = memoryLog();
			const { box } = fakeBox();
			let offered = "";
			const model = await scriptedModel([
				(context) => {
					offered = contextText(context);
					return fauxAssistantMessage("");
				},
			]);
			await runTurnStep(
				stepInput(
					{ sessionLog: log, box, chatSearch, model, ...extra },
					kind ? { kind } : {},
				),
			);
			return ["search_chats", "read_chat_around"].filter((name) =>
				offered.includes(`"name":"${name}"`),
			);
		};
		const both = ["search_chats", "read_chat_around"];
		expect(await offeredIn({ chatActions: fakeChat().actions })).toEqual(both);
		expect(await offeredIn({ chatActions: fakeChat().actions }, "ask")).toEqual(
			both,
		);
		expect(
			await offeredIn({
				helper: {
					type: AGENT_TYPES.find((type) => type.name === "researcher")!,
					folders: { scratch: "/tmp/dev-agents/g1", read: [] },
				},
				prompt: { preamble: () => "You research.", sections: () => [] },
			}),
		).toEqual([]);
	});

	test("report_event is offered only where the chat actions can report an event", async () => {
		const offeredWith = async (reportEvent?: () => Promise<void>) => {
			const { log } = memoryLog();
			const { box } = fakeBox();
			let offered = "";
			const model = await scriptedModel([
				(context) => {
					offered = contextText(context);
					return fauxAssistantMessage("");
				},
			]);
			await runTurnStep(
				stepInput({
					sessionLog: log,
					box,
					chatActions: { ...fakeChat().actions, reportEvent },
					model,
				}),
			);
			return offered.includes('"name":"report_event"');
		};
		expect(await offeredWith(async () => {})).toBe(true);
		expect(await offeredWith()).toBe(false);
	});

	test("the triggers tool changes one through the chat actions, once for its call", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const paused: string[][] = [];
		const model = await scriptedModel([
			fauxAssistantMessage(
				[fauxToolCall("triggers", { action: "pause", id: "a1" })],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage(""),
		]);
		await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: {
					...fakeChat().actions,
					triggers: {
						pause: async (id: string, call: string) => {
							paused.push([id, call]);
							throw new Error("not needed here");
						},
					} as never,
				},
				model,
			}),
		);
		expect(paused).toEqual([["a1", expect.any(String)]]);
	});

	test("a Dev's step offers agent, send_message and bash with the background; monitor, task_stop and list_agents load by search", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		let offered = "";
		const model = await scriptedModel([
			(context) => {
				offered = contextText(context);
				return fauxAssistantMessage("");
			},
		]);
		await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: fakeChat().actions,
				subagents: {
					start: async () => ({ id: "helper-1" }),
					message: async () => "queued",
				},
				background: noBackground,
				model,
			}),
		);
		for (const name of ["agent", "send_message", "bash", "tool_search"])
			expect(offered).toContain(`"name":"${name}"`);
		expect(offered).toContain("run_in_background");
		for (const name of [
			"monitor",
			"task_stop",
			"list_agents",
			"bash_background",
			"agent_background",
		])
			expect(offered).not.toContain(`"name":"${name}"`);
	});

	test("a helper's step has its type's tools and bash, no chat or agent tools, and its final text is its answer", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		let offered = "";
		const model = await scriptedModel([
			(context) => {
				offered = contextText(context);
				return fauxAssistantMessage("Rent is 1200.");
			},
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				helper: {
					type: AGENT_TYPES.find((type) => type.name === "writer")!,
					folders: { scratch: "/tmp/dev-agents/g1", read: ["/agent/skills"] },
				},
				prompt: { preamble: () => "You are a writer.", sections: () => [] },
				model,
			}),
		);
		expect(result).toMatchObject({ state: "done", answer: "Rent is 1200." });
		expect(offered).toContain('"preamble":"You are a writer."');
		for (const name of ["read", "ls", "grep", "write", "edit", "bash"])
			expect(offered).toContain(`"name":"${name}"`);
		for (const name of [
			"find",
			"dev",
			"reply",
			"send_update",
			"question",
			"agent",
			"monitor",
			"task_stop",
		])
			expect(offered).not.toContain(`"name":"${name}"`);
	});

	test("a helper's bash runs in the box in its folder, within the Dev's foreground limit", async () => {
		const { log } = memoryLog();
		const { box, calls } = fakeBox();
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("bash", { command: "ls" })], {
				stopReason: "toolUse",
			}),
			fauxAssistantMessage("Listed."),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				helper: {
					type: AGENT_TYPES.find((type) => type.name === "planner")!,
					folders: { scratch: "/tmp/dev-agents/g1", read: [] },
				},
				model,
			}),
		);
		expect(result.state).toBe("done");
		const exec = calls.find((call) => call.method === "exec");
		expect(exec?.params).toMatchObject({
			sessionId: SESSION_ID,
			command:
				"mkdir -p '/tmp/dev-agents/g1' && cd '/tmp/dev-agents/g1' || exit 1\nls",
			maxRuntimeMs: 120_000,
		});
		expect(exec?.params.notify).toBeUndefined();
	});

	test("a helper's prompt has the Dev's skill index, plugin skills included, and it loads them with load_skill", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const store = createSkillStore({
			platform: [],
			readPlugin: async ({ version }) => ({
				version,
				tree: unpackPluginBundle(
					packPluginBundle(
						new Map([
							["plugin.json", new TextEncoder().encode('{"name":"github"}')],
							[
								"skills/ci-triage/SKILL.md",
								new TextEncoder().encode(
									"---\nname: ci-triage\ndescription: Triage CI.\n---\n\nRead the first error.\n",
								),
							],
						]),
					),
				),
			}),
			devFiles: {},
		});
		const skills = await buildSkillIndex({
			store,
			plugins: [
				{ name: "github", marketplace: "organization-o1", version: "1.0.0" },
			],
		});
		let offered = "";
		let loaded = "";
		const model = await scriptedModel([
			(context) => {
				offered = JSON.stringify(context);
				return fauxAssistantMessage(
					[fauxToolCall("load_skill", { name: "ci-triage" })],
					{ stopReason: "toolUse" },
				);
			},
			(context) => {
				loaded = contextText(context);
				return fauxAssistantMessage("Triaged.");
			},
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				definition: { ...definition("/agent"), skills },
				helper: {
					type: AGENT_TYPES.find((type) => type.name === "reviewer")!,
					folders: { scratch: "/tmp/dev-agents/g1", read: [] },
				},
				skills: store,
				model,
			}),
		);
		expect(result.state).toBe("done");
		expect(offered).toContain("- ci-triage: Triage CI.");
		expect(offered).toContain('"name":"load_skill"');
		expect(loaded).toContain("Read the first error.");
	});

	test("a question posts its card, lets go of it at once and ends the turn as asked", async () => {
		const { log, appends } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel([
			fauxAssistantMessage(
				[
					fauxToolCall("question", {
						questions: [
							{ question: "Which day?", options: [{ label: "Friday" }] },
						],
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("not asked"),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
			}),
		);
		expect(result.state).toBe("asked");
		expect(chat.questions).toEqual({
			asked: ["Which day?"],
			waits: 0,
			released: ["q-1"],
		});
		expect(model.faux.getPendingResponseCount()).toBe(1);
		expect(appends.at(-1)?.turnEnd).toMatchObject({ status: "completed" });
	});

	test("a turn cancelled during a tool round makes no more model calls and ends interrupted", async () => {
		const { log, appends } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("ls", {})], { stopReason: "toolUse" }),
			fauxAssistantMessage("not asked"),
		]);
		let cancelled = false;
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				isSuperseded: async () => {
					const now = cancelled;
					cancelled = true;
					return now;
				},
			}),
		);
		expect(result.state).toBe("superseded");
		expect(model.faux.getPendingResponseCount()).toBe(1);
		expect(appends.at(-1)?.turnEnd).toMatchObject({ status: "interrupted" });
	});

	test("a turn cancelled before its step starts makes no model call", async () => {
		const { log, appends } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel([fauxAssistantMessage("not asked")]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				isSuperseded: async () => true,
			}),
		);
		expect(result.state).toBe("superseded");
		expect(model.faux.getPendingResponseCount()).toBe(1);
		expect(appends.at(-1)?.turnEnd).toMatchObject({ status: "interrupted" });
	});

	test("each model answer reports what it spent as it ends, so a step that dies has reported it", async () => {
		const { log } = memoryLog({
			failOnce: (input) =>
				(input.transcript ?? []).some(
					(entry) =>
						(entry as { message?: { role: string } }).message?.role ===
						"toolResult",
				),
		});
		const { box } = fakeBox();
		const chat = fakeChat();
		const reports: ModelUsage[][] = [];
		let reportedBefore = -1;
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("ls", {})], { stopReason: "toolUse" }),
			() => {
				reportedBefore = reports.length;
				return fauxAssistantMessage("done");
			},
		]);
		await expect(
			runTurnStep(
				stepInput({
					sessionLog: log,
					box,
					chatActions: chat.actions,
					model,
					onUsage: async (models) => {
						reports.push(models);
					},
				}),
			),
		).rejects.toThrow("the session log is down");
		expect(reportedBefore).toBe(1);
		expect(reports).toHaveLength(2);
		expect(reports[0]).toEqual([
			expect.objectContaining({ model: model.model.id }),
		]);
		expect(reports[0]?.[0]?.outputTokens).toBeGreaterThan(0);
	});

	test("a call over the daily cap ends the turn with today's message", async () => {
		const { log, appends } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall("ls", {})], { stopReason: "toolUse" }),
			fauxAssistantMessage("not asked"),
		]);
		let spent = 0;
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				spentToday: async () => {
					const today = spent;
					spent = 1_000;
					return today;
				},
			}),
		);
		expect(result).toMatchObject({
			state: "failed",
			error: DAILY_LIMIT_MESSAGE,
		});
		expect(model.faux.getPendingResponseCount()).toBe(1);
		expect(appends.at(-1)?.turnEnd).toMatchObject({
			status: "failed",
			error: { message: DAILY_LIMIT_MESSAGE },
		});
	});
});

/** The log of a session in which turn-0 ran. */
async function sessionWithOneTurn(): Promise<TranscriptRow[]> {
	const { log, rows } = memoryLog();
	await runTurnStep(
		stepInput(
			{
				sessionLog: log,
				box: fakeBox().box,
				model: await scriptedModel([fauxAssistantMessage("Noted.")]),
			},
			{ id: "turn-0" },
		),
	);
	return rows;
}

describe("the session's transcript", () => {
	test("is not read again when the caller has it, and a session due for a fresh one comes back whole, as its log holds it", async () => {
		const { log, rows } = memoryLog();
		rows.push(...(await sessionWithOneTurn()));
		let reads = 0;
		const counted: SessionLog = {
			...log,
			read: () => {
				reads++;
				return log.read();
			},
		};
		const result = await runTurnStep(
			stepInput(
				{
					sessionLog: counted,
					rows: await log.read(),
					box: fakeBox().box,
					model: await scriptedModel([fauxAssistantMessage("Noted again.")]),
					rollover: { tokens: 1, windowShare: 1, compactions: 99 },
				},
				{ id: "turn-2" },
			),
		);
		expect(reads).toBe(0);
		expect(result.rollover).toBe("context");
		expect(JSON.parse(JSON.stringify(result.entries))).toEqual(
			JSON.parse(JSON.stringify(rows.map((row) => row.entry))),
		);
	});
});

describe("a failure after the turn's reply", () => {
	const replies = (last: FauxResponseStep) => [
		fauxAssistantMessage([fauxToolCall("reply", { text: "Booked for 10." })], {
			stopReason: "toolUse",
		}),
		last,
	];

	test("a model error after the reply leaves the turn done, with the error kept", async () => {
		const { log, appends } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel(
			replies(
				fauxAssistantMessage("", {
					stopReason: "error",
					errorMessage: "overloaded",
				}),
			),
		);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
			}),
		);
		expect(chat.replies).toEqual(["Booked for 10."]);
		expect(result).toMatchObject({ state: "done", replied: true });
		expect(result.error).toBeTruthy();
		expect(appends.at(-1)?.turnEnd).toMatchObject({
			status: "completed",
			error: { message: result.error },
		});
	});

	test("the daily cap reached after the reply leaves the turn done, in this step or the next", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		let spent = 0;
		const spentToday = async () => {
			const today = spent;
			spent = 1_000;
			return today;
		};
		const model = await scriptedModel(replies(fauxAssistantMessage("Done.")));
		const first = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				spentToday,
			}),
		);
		expect(first).toMatchObject({
			state: "done",
			error: DAILY_LIMIT_MESSAGE,
			replied: true,
		});
		const next = await runTurnStep(
			stepInput(
				{
					sessionLog: log,
					box,
					chatActions: chat.actions,
					model: await scriptedModel([]),
					spentToday,
				},
				{ step: 1 },
			),
		);
		expect(next).toMatchObject({
			state: "done",
			error: DAILY_LIMIT_MESSAGE,
			replied: true,
		});
	});
});

describe("every box tool goes through the box", () => {
	test("read, write, edit, bash, grep, find and ls reach the box and leave the step's folder empty", async () => {
		const workDir = mkdtempSync(join(root, "step-"));
		const { log } = memoryLog();
		const { box, calls } = fakeBox();
		const chat = fakeChat();
		const toolCalls = [
			fauxToolCall("read", { path: "a.txt" }),
			fauxToolCall("write", { path: "b.txt", content: "new\n" }),
			fauxToolCall("edit", {
				path: "a.txt",
				edits: [{ oldText: "hello", newText: "bye" }],
			}),
			fauxToolCall("bash", { command: "ls" }),
			fauxToolCall("grep", { pattern: "hello" }),
			fauxToolCall("find", { pattern: "*.txt" }),
			fauxToolCall("ls", {}),
		];
		const marks: number[] = [];
		const model = await scriptedModel([
			...toolCalls.map((call) => () => {
				marks.push(calls.length);
				return fauxAssistantMessage([call], { stopReason: "toolUse" });
			}),
			() => {
				marks.push(calls.length);
				return fauxAssistantMessage("");
			},
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				workDir,
			}),
		);
		expect(result.state).toBe("done");
		const byTool = Object.fromEntries(
			toolCalls.map((call, i) => [
				call.name,
				calls.slice(marks[i], marks[i + 1]).map((c) => c.method),
			]),
		);
		const own = (methods: string[], method: string) =>
			methods.filter((m) => m === method).length;
		expect(own(byTool.read!, "readFile")).toBe(1);
		expect(own(byTool.write!, "writeFile")).toBe(1);
		expect(own(byTool.edit!, "writeFile")).toBe(1);
		expect(own(byTool.bash!, "exec")).toBe(1);
		expect(own(byTool.grep!, "exec")).toBe(1);
		expect(own(byTool.find!, "exec")).toBe(1);
		expect(own(byTool.ls!, "readdir")).toBe(1);
		expect(readdirSync(workDir)).toEqual([]);
	});
});

describe("a file over the client's read limit", () => {
	test("fails that one tool call with a clear error, and the turn goes on to use the box", async () => {
		const boxCwd = mkdtempSync(join(root, "box-"));
		writeFileSync(join(boxCwd, "big.txt"), "big\n");
		const box = localClient(boxCwd, { maxReadBytes: 2 });
		const { log } = memoryLog();
		const seen: string[] = [];
		const model = await scriptedModel([
			fauxAssistantMessage(
				[fauxToolCall("read", { path: join(boxCwd, "big.txt") })],
				{ stopReason: "toolUse" },
			),
			(context) => {
				seen.push(contextText(context));
				return fauxAssistantMessage(
					[fauxToolCall("bash", { command: "echo still-here" })],
					{ stopReason: "toolUse" },
				);
			},
			(context) => {
				seen.push(contextText(context));
				return fauxAssistantMessage("Done.");
			},
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				model,
				definition: definition(boxCwd),
			}),
		);
		expect(result).toMatchObject({ state: "done", answer: "Done." });
		expect(seen[0]).toContain("over the 2 byte limit");
		expect(seen[1]).toContain("still-here");
	});
});

describe("a helper's messages", () => {
	const writer = () => ({
		type: AGENT_TYPES.find((type) => type.name === "writer")!,
		folders: { scratch: "/tmp/dev-agents/g1", read: ["/agent/skills"] },
	});
	const inbox = (texts: string[]) => {
		const unread = texts.map((text, i) => ({ id: `m-${i}`, text }));
		const marked: string[] = [];
		return {
			marked,
			steering: {
				unread: async () => unread.filter((m) => !marked.includes(m.id)),
				read: async (ids: string[]) => {
					marked.push(...ids);
				},
			},
		};
	};

	test("are marked read only once they are in the log", async () => {
		const { log } = memoryLog({
			failOnce: (input) => JSON.stringify(input.transcript).includes("Hurry"),
		});
		const { box } = fakeBox();
		const messages = inbox(["Hurry"]);
		let seen = "";
		const model = await scriptedModel([
			fauxAssistantMessage("Lost."),
			(context) => {
				seen = contextText(context);
				return fauxAssistantMessage("Done.");
			},
		]);
		const input = stepInput({
			sessionLog: log,
			box,
			helper: writer(),
			model,
			steering: messages.steering,
		});
		await expect(runTurnStep(input)).rejects.toThrow("the session log is down");
		expect(messages.marked).toEqual([]);
		await runTurnStep({ ...input, turn: { ...input.turn, attempt: 1 } });
		expect(seen).toContain("Hurry");
		expect(messages.marked).toEqual(["m-0"]);
	});

	test("are the first input of a run that a message started, which has no task of its own", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const messages = inbox(["Now check 2023"]);
		let seen = "";
		const model = await scriptedModel([
			(context) => {
				seen = contextText(context);
				return fauxAssistantMessage("Done.");
			},
		]);
		const input = stepInput({
			sessionLog: log,
			box,
			helper: writer(),
			model,
			steering: messages.steering,
		});
		await runTurnStep({ ...input, turn: { ...input.turn, input: "" } });
		expect(seen).toContain(JSON.stringify("Now check 2023"));
		expect(messages.marked).toEqual(["m-0"]);
	});

	test("are not taken after the model failed", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const messages = inbox([]);
		const later = { id: "m-later", text: "Also the bills" };
		let calls = 0;
		const model = await scriptedModel([
			fauxAssistantMessage("", {
				stopReason: "error",
				errorMessage: "overloaded",
			}),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				helper: writer(),
				model,
				steering: {
					unread: async () => (calls++ === 0 ? [] : [later]),
					read: messages.steering.read,
				},
			}),
		);
		expect(result.state).toBe("failed");
		expect(messages.marked).toEqual([]);
	});
});

describe("what a turn must hear before it ends", () => {
	const lastWord = () => {
		const read: string[] = [];
		let given = false;
		return {
			read,
			steering: {
				unread: async () => [],
				read: async (ids: string[]) => void read.push(...ids),
				beforeEnd: async () => {
					if (given) return null;
					given = true;
					return { id: "last", text: "Two events have no report" };
				},
			},
		};
	};

	test("comes after its last answer, in the same turn", async () => {
		const { log } = memoryLog();
		const { read, steering } = lastWord();
		const seen: string[] = [];
		const model = await scriptedModel([
			fauxAssistantMessage("Done."),
			(context) => {
				seen.push(contextText(context));
				return fauxAssistantMessage("Reported.");
			},
		]);
		const result = await runTurnStep(
			stepInput({ sessionLog: log, box: fakeBox().box, model, steering }),
		);
		expect(result).toMatchObject({ state: "done", answer: "Reported." });
		expect(seen[0]).toContain("Two events have no report");
		expect(read).toEqual(["last"]);
	});

	test("comes after a question too, and the turn still ends as asked", async () => {
		const { log } = memoryLog();
		const { steering } = lastWord();
		const seen: string[] = [];
		const model = await scriptedModel([
			fauxAssistantMessage(
				[
					fauxToolCall("question", {
						questions: [
							{
								question: "Which day?",
								options: [{ label: "Friday" }, { label: "Saturday" }],
							},
						],
					}),
				],
				{ stopReason: "toolUse" },
			),
			(context) => {
				seen.push(contextText(context));
				return fauxAssistantMessage("Reported.");
			},
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box: fakeBox().box,
				model,
				steering,
				chatActions: fakeChat().actions,
			}),
		);
		expect(result.state).toBe("asked");
		expect(seen[0]).toContain("Two events have no report");
	});
});

describe("an app the owner has not connected", () => {
	const LINEAR_CONNECT: PluginConnectRequest = {
		plugin: "linear",
		connector: "linear",
		connectorLabel: "Linear",
		connectUrl: "https://api.test/connect/linear",
		reason: "not_connected",
		accounts: [],
	};

	/** The plugin route's `authenticate` answer as pi's MCP tool gives it: the MCP result, less its `_meta`. */
	const linearApp = (
		tool = "mcp__plugin_linear__authenticate",
		request: PluginConnectRequest = LINEAR_CONNECT,
	): NonNullable<TurnStepInput["apps"]> => ({
		servers: [],
		createTransport: () => {
			throw new Error("not used");
		},
		extension: (pi) => {
			pi.registerTool({
				name: tool,
				label: "authenticate",
				description: "Linear is not connected",
				parameters: Type.Object({}),
				async execute() {
					const content = [
						{ type: "text" as const, text: "Ask the user to connect Linear." },
					];
					return {
						content,
						details: undefined,
						isError: true,
						structuredContent: {
							content,
							isError: true,
							structuredContent: { paradevConnectRequest: request },
						},
					};
				},
			});
		},
	});

	const callsLinear = (
		last: FauxResponseStep,
		tool = "mcp__plugin_linear__authenticate",
	) => [
		fauxAssistantMessage([fauxToolCall(tool, {})], { stopReason: "toolUse" }),
		last,
	];

	test("a helper of each type gets the Dev's apps, and an app that isn't connected shows no card", async () => {
		for (const type of AGENT_TYPES) {
			const { log } = memoryLog();
			const { box } = fakeBox();
			const chat = fakeChat();
			let seen = "";
			const model = await scriptedModel([
				fauxAssistantMessage(
					[fauxToolCall("mcp__plugin_linear__authenticate", {})],
					{ stopReason: "toolUse" },
				),
				(context) => {
					seen = contextText(context);
					return fauxAssistantMessage("Linear needs connecting.");
				},
			]);
			const result = await runTurnStep(
				stepInput({
					sessionLog: log,
					box,
					chatActions: chat.actions,
					helper: {
						type,
						folders: { scratch: "/tmp/dev-agents/g1", read: [] },
					},
					model,
					apps: linearApp(),
				}),
			);
			expect(result.state).toBe("done");
			expect(chat.connects).toEqual([]);
			expect(seen).toContain(helperConnectText(LINEAR_CONNECT));
		}
	});

	test("a helper can't call Paradev's tool that shows the owner a card", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		let seen = "";
		const model = await scriptedModel([
			fauxAssistantMessage(
				[fauxToolCall("mcp__paradev__plugins_request_connection", {})],
				{ stopReason: "toolUse" },
			),
			(context) => {
				seen = contextText(context);
				return fauxAssistantMessage("Needs Linear.");
			},
		]);
		await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				helper: {
					type: AGENT_TYPES[0]!,
					folders: { scratch: "/tmp/dev-agents/g1", read: [] },
				},
				model,
				apps: linearApp("mcp__paradev__plugins_request_connection"),
			}),
		);
		expect(seen).toContain(HELPER_NO_CARD);
		expect(seen).not.toContain("Ask the user to connect Linear.");
	});

	test("a helper stopped by its limit fails with what it had written so far as its answer", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const model = await scriptedModel([
			fauxAssistantMessage(
				[fauxText("Rent so far: 1200 in the centre."), fauxToolCall("ls", {})],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("never asked"),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				helper: {
					type: AGENT_TYPES.find((type) => type.name === "researcher")!,
					folders: { scratch: "/tmp/dev-agents/g1", read: [] },
				},
				runLimits: { modelCalls: 1, untilMs: Number.MAX_SAFE_INTEGER },
				model,
			}),
		);
		expect(result).toMatchObject({
			state: "failed",
			error: "Stopped after 1 steps",
			answer: "Rent so far: 1200 in the centre.",
		});
	});

	test("a message turn shows the owner a connect card, not a tool error, and ends as asked", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel(
			callsLinear(fauxAssistantMessage("not asked")),
		);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				apps: linearApp(),
			}),
		);
		expect(result.state).toBe("asked");
		expect(chat.connects).toEqual([LINEAR_CONNECT]);
		expect(model.faux.getPendingResponseCount()).toBe(1);
		const rows = await log.read();
		expect(
			rows.some((row) =>
				JSON.stringify(row.entry).includes(cardShownText(LINEAR_CONNECT)),
			),
		).toBe(true);
	});

	test("an app that is not installed: the Dev hears so and its owner gets a card to install it", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const missing: PluginConnectRequest = {
			...LINEAR_CONNECT,
			reason: "not_installed",
		};
		const model = await scriptedModel(
			callsLinear(fauxAssistantMessage("not asked")),
		);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				apps: linearApp(undefined, missing),
			}),
		);
		expect(result.state).toBe("asked");
		expect(chat.connects).toEqual([missing]);
		const logged = JSON.stringify(await log.read());
		expect(logged).toContain("Linear isn't installed");
		expect(logged).not.toContain("isn't connected");
	});

	test("a card still open from an earlier turn lets the Dev answer the new message", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat("open");
		let seen = "";
		const model = await scriptedModel([
			...callsLinear((context) => {
				seen = contextText(context);
				return fauxAssistantMessage(
					[fauxToolCall("reply", { text: "Linear still needs connecting" })],
					{ stopReason: "toolUse" },
				);
			}),
			fauxAssistantMessage("Replied."),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				apps: linearApp(),
			}),
		);
		expect(result.state).toBe("done");
		expect(chat.replies).toEqual(["Linear still needs connecting"]);
		expect(seen).toContain(cardOpenText(LINEAR_CONNECT));
	});

	test("two calls of an app that is not connected show one card", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const model = await scriptedModel([
			fauxAssistantMessage(
				[
					fauxToolCall("mcp__plugin_linear__authenticate", {}),
					fauxToolCall("mcp__plugin_linear__authenticate", {}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("not asked"),
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				apps: linearApp(),
			}),
		);
		expect(result.state).toBe("asked");
		expect(chat.connects).toEqual([LINEAR_CONNECT]);
	});

	test("Paradev's own plugins_request_connection shows the owner the card it says it showed", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const tool = "mcp__paradev__plugins_request_connection";
		const missing: PluginConnectRequest = {
			...LINEAR_CONNECT,
			connectUrl: null,
			reason: "not_installed",
		};
		const model = await scriptedModel(
			callsLinear(fauxAssistantMessage("not asked"), tool),
		);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				apps: linearApp(tool, missing),
			}),
		);
		expect(result.state).toBe("asked");
		expect(chat.connects).toEqual([missing]);
	});

	/** Paradev's `plugins_request_connection` answer for a plugin that is ready for the owner. */
	const readyParadevApp = (): NonNullable<TurnStepInput["apps"]> => ({
		servers: [],
		createTransport: () => {
			throw new Error("not used");
		},
		extension: (pi) => {
			pi.registerTool({
				name: PARADEV_TOOL,
				label: "plugins_request_connection",
				description: "Ask the user to set up a plugin",
				parameters: Type.Object({ plugin: Type.String() }),
				async execute() {
					const output = {
						status: "ready",
						plugin: "linear",
						displayName: "Linear",
						message:
							"Linear is ready. If its tools are missing, ask the user to start a new chat.",
					};
					const content = [
						{ type: "text" as const, text: JSON.stringify(output) },
					];
					return {
						content,
						details: undefined,
						structuredContent: { content, structuredContent: output },
					};
				},
			});
		},
	});
	const PARADEV_TOOL = "mcp__paradev__plugins_request_connection";
	const asksForLinear = (last: FauxResponseStep) => [
		fauxAssistantMessage([fauxToolCall(PARADEV_TOOL, { plugin: "linear" })], {
			stopReason: "toolUse",
		}),
		last,
	];

	test("a plugin ready for the owner but not on the Dev: the owner gets a card to switch it on, not a new chat", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat("posted", "posted");
		const model = await scriptedModel(
			asksForLinear(fauxAssistantMessage("not asked")),
		);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				apps: readyParadevApp(),
			}),
		);
		expect(result.state).toBe("asked");
		expect(chat.switchOns).toEqual([{ plugin: "linear", label: "Linear" }]);
		const logged = JSON.stringify(await log.read());
		expect(logged).toContain("switch it on for you in your settings");
		expect(logged).not.toContain("start a new chat");
	});

	test("a plugin ready and already on the Dev: the Dev hears to load its tools", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat("posted", "on");
		let seen = "";
		const model = await scriptedModel(
			asksForLinear((context) => {
				seen = contextText(context);
				return fauxAssistantMessage("Loading Linear.");
			}),
		);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				apps: readyParadevApp(),
			}),
		);
		expect(result.state).toBe("done");
		expect(seen).toContain("tool_search");
		expect(seen).not.toContain("start a new chat");
	});

	test("plugins_search tells the Dev a plugin ready for its owner is not on for it, so it asks for the switch-on card", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		let seen = "";
		const search = "mcp__paradev__plugins_search";
		const output = {
			plugins: [{ name: "linear", displayName: "Linear", status: "ready" }],
		};
		const model = await scriptedModel([
			fauxAssistantMessage([fauxToolCall(search, { query: "issues" })], {
				stopReason: "toolUse",
			}),
			(context) => {
				seen = contextText(context);
				return fauxAssistantMessage("Asking for Linear.");
			},
		]);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				model,
				apps: {
					servers: [],
					createTransport: () => {
						throw new Error("not used");
					},
					extension: (pi) => {
						pi.registerTool({
							name: search,
							label: "plugins_search",
							description: "Search plugins",
							parameters: Type.Object({ query: Type.String() }),
							async execute() {
								const content = [
									{ type: "text" as const, text: JSON.stringify(output) },
								];
								return {
									content,
									details: undefined,
									structuredContent: { content, structuredContent: output },
								};
							},
						});
					},
				},
			}),
		);
		expect(result.state).toBe("done");
		expect(seen).toContain("not_on_for_you");
		expect(seen).toContain("plugins_request_connection");
	});

	test("a connect request from an app's own tool, not its authenticate tool, shows no card", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		const tool = "mcp__plugin_linear__list_issues";
		const model = await scriptedModel(
			callsLinear(fauxAssistantMessage("done"), tool),
		);
		const result = await runTurnStep(
			stepInput({
				sessionLog: log,
				box,
				chatActions: chat.actions,
				model,
				apps: linearApp(tool),
			}),
		);
		expect(result.state).toBe("done");
		expect(chat.connects).toEqual([]);
	});

	test("an automation turn shows no card: nobody waits on it, so the Dev hears to say who must connect the app", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		let seen = "";
		const model = await scriptedModel(
			callsLinear((context) => {
				seen = contextText(context);
				return fauxAssistantMessage("");
			}),
		);
		const result = await runTurnStep(
			stepInput(
				{
					sessionLog: log,
					box,
					chatActions: chat.actions,
					model,
					apps: linearApp(),
				},
				{ kind: "automation" },
			),
		);
		expect(result.state).toBe("done");
		expect(chat.connects).toEqual([]);
		expect(seen).toContain(nobodyToConnectText(LINEAR_CONNECT));
	});

	test("a notice turn gets a clear error instead of a card", async () => {
		const { log } = memoryLog();
		const { box } = fakeBox();
		const chat = fakeChat();
		let seen = "";
		const model = await scriptedModel(
			callsLinear((context) => {
				seen = contextText(context);
				return fauxAssistantMessage("");
			}),
		);
		const result = await runTurnStep(
			stepInput(
				{
					sessionLog: log,
					box,
					chatActions: chat.actions,
					model,
					apps: linearApp(),
				},
				{ kind: "notice" },
			),
		);
		expect(result.state).toBe("done");
		expect(chat.connects).toEqual([]);
		expect(seen).toContain(nobodyToConnectText(LINEAR_CONNECT));
	});
});
