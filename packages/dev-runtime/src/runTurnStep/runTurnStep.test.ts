import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ModelRuntime } from "@paradev/harness/embed";
import {
	type FauxResponseStep,
	fauxAssistantMessage,
	fauxProvider,
	fauxToolCall,
} from "@paradev/harness/embed/ai";
import type { BoxHost } from "../boxHost/index.ts";
import type { ChatActions } from "../chatTools/index.ts";
import { buildDevDefinition } from "../definition/index.ts";
import type {
	AppendInput,
	SessionLog,
	TranscriptRow,
} from "../sessionLog/index.ts";
import { runTurnStep, type TurnStepInput } from "./runTurnStep.ts";

const root = mkdtempSync(join(tmpdir(), "run-turn-step-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const SESSION_ID = "0b6c1f7e-3a52-4d0e-9a51-8f1f6d6b2c11";

function memoryLog(
	options: { failOnce?: (input: AppendInput) => boolean } = {},
) {
	const rows: TranscriptRow[] = [];
	const appends: AppendInput[] = [];
	const keys = new Set<string>();
	let failed = false;
	const log: SessionLog = {
		read: async () => rows.map((row) => ({ ...row })),
		async append(input) {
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

function fakeChat() {
	const replies: string[] = [];
	const actions: ChatActions = {
		reply: async (text) => {
			replies.push(text);
		},
		sendUpdate: async () => {},
		sketch: async () => ({}) as never,
		reportEvents: async () => 0,
		questions: {
			ask: async () => ({ id: "q-1" }),
			wait: async () => ({ status: "open" }),
			release: async () => ({ status: "open" }),
			cancel: async () => {},
			notify: async () => {},
		},
	};
	return { actions, replies };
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
	const box = {
		initialize: record("initialize", () => ({
			version: "exec/v1" as const,
			cwd: "/agent",
			homeDir: "/home/dev",
			platform: "linux",
			shell: "bash",
			features: ["env", "notify", "list"] as ("env" | "notify" | "list")[],
		})),
		processStart: record("process/start", () => ({
			processId: "j_1",
			status: "running" as const,
			pid: 7,
		})),
		processRead: record("process/read", (params) => ({
			status: "done" as const,
			chunk: "a.txt\n".slice(Number(params.fromOffset)),
			nextOffset: 6,
			exitCode: 0,
			matched: false,
		})),
		processTerminate: record("process/terminate", () => ({
			status: "killed" as const,
		})),
		processList: record("process/list", () => ({ processes: [] })),
		fsReadFile: record("fs/readFile", () => ({
			base64: Buffer.from("hello\n").toString("base64"),
			size: 6,
		})),
		fsWriteFile: record("fs/writeFile", () => ({ size: 6 })),
		fsGetMetadata: record("fs/getMetadata", (params) => ({
			exists: true as const,
			isFile: String(params.path).endsWith(".txt"),
			isDirectory: !String(params.path).endsWith(".txt"),
			size: 6,
			mtimeMs: 0,
		})),
		fsReadDirectory: record("fs/readDirectory", () => [
			{ name: "a.txt", isDirectory: false },
		]),
		fsCreateDirectory: record("fs/createDirectory", () => ({
			ok: true as const,
		})),
		call: async () => {
			throw new Error("not used");
		},
		callUnchecked: async () => {
			throw new Error("not used");
		},
	} as BoxHost;
	return { box, calls };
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
		Pick<TurnStepInput, "sessionLog" | "boxHost" | "chatActions" | "model">,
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
				boxHost: box,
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
		expect(own(byTool.read!, "fs/readFile")).toBe(1);
		expect(own(byTool.write!, "fs/writeFile")).toBe(1);
		expect(own(byTool.edit!, "fs/writeFile")).toBe(1);
		expect(own(byTool.bash!, "process/start")).toBe(1);
		expect(own(byTool.grep!, "process/start")).toBe(1);
		expect(own(byTool.find!, "process/start")).toBe(1);
		expect(own(byTool.ls!, "fs/readDirectory")).toBe(1);
		expect(readdirSync(workDir)).toEqual([]);
	});
});
