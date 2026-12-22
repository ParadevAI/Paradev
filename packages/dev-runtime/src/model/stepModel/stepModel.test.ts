import { expect, test } from "bun:test";
import { tmpdir } from "node:os";
import type { HostClient } from "@superset_sh/harness/embed";
import type { ChatActions, QuestionCard } from "../../chatTools/index.ts";
import { buildDevDefinition } from "../../definition/index.ts";
import { runTurnStep } from "../../runTurnStep/index.ts";
import type { SessionLog } from "../../sessionLog/index.ts";
import { DEFAULT_TIERS } from "../defaults/index.ts";
import { createStepModel, type StepScript } from "./stepModel.ts";

const definition = buildDevDefinition({
	devId: "dev-1",
	chatId: "chat-1",
	dev: { kind: "custom", name: "Juniper", description: "" },
	groupName: null,
	ownerName: "Alice",
	ownerOneToOne: false,
	devAsk: false,
	apps: [],
	skills: [],
	dailyTokens: 1_000,
});

async function scriptedStep(chat: ChatActions, script: StepScript) {
	const log: SessionLog = {
		read: async () => [],
		append: async () => ({ duplicate: false }),
	};
	return runTurnStep({
		turn: { id: "turn-1", step: 0, attempt: 1, input: "hi", startedAtMs: 0 },
		session: { id: "1f0e9c7a-2b3d-4e5f-8a9b-0c1d2e3f4a5b" },
		definition,
		prompt: { preamble: () => "", sections: () => [] },
		sessionLog: log,
		box: {} as HostClient,
		chatActions: chat,
		model: await createStepModel({
			tiers: DEFAULT_TIERS,
			gatewayKey: null,
			script,
		}),
	});
}

test("the scripted step model posts its updates, then replies to the prompt", async () => {
	const posted: string[] = [];
	const chat = {
		reply: async (text: string) => {
			posted.push(`reply: ${text}`);
		},
		sendUpdate: async (text: string) => {
			posted.push(`update: ${text}`);
		},
	} as unknown as ChatActions;
	const result = await scriptedStep(chat, {
		reply: (prompt) => `You said ${prompt}`,
		updates: 2,
	});
	expect(result.state).toBe("done");
	expect(posted).toEqual([
		"update: Working (1)",
		"update: Working (2)",
		"reply: You said hi",
	]);
});

test("the scripted step model asks its question, and the turn ends as asked", async () => {
	const asked: string[] = [];
	const chat = {
		questions: {
			ask: async (card: QuestionCard) => {
				asked.push(card.title);
				return { id: "q-1" };
			},
			release: async () => ({ status: "open" }),
		},
	} as unknown as ChatActions;
	const result = await scriptedStep(chat, {
		reply: () => "not asked",
		ask: (prompt) => `Ship ${prompt}?`,
	});
	expect(result.state).toBe("asked");
	expect(asked).toEqual(["Ship hi?"]);
});

async function keylessStep(input: string) {
	const posted: string[] = [];
	const chat = {
		reply: async (text: string) => {
			posted.push(text);
		},
	} as unknown as ChatActions;
	const result = await runTurnStep({
		turn: { id: "turn-1", step: 0, attempt: 1, input, startedAtMs: 0 },
		session: { id: "1f0e9c7a-2b3d-4e5f-8a9b-0c1d2e3f4a5b" },
		definition,
		prompt: { preamble: () => "", sections: () => [] },
		sessionLog: {
			read: async () => [],
			append: async () => ({ duplicate: false }),
		},
		box: {} as HostClient,
		chatActions: chat,
		model: await createStepModel({
			tiers: DEFAULT_TIERS,
			gatewayKey: null,
			faux: { agentDir: tmpdir(), devName: "Juniper" },
		}),
	});
	return { state: result.state, posted };
}

test("the keyless dev model says the name its definition gives", async () => {
	expect(await keylessStep("## New Dev\nSay hello.")).toEqual({
		state: "done",
		posted: ["Hi, I'm Juniper. What would you like me to help you with?"],
	});
});

test("the keyless dev model answers a trigger event's turn in the chat", async () => {
	expect(
		await keylessStep("## Trigger event\n- Trigger: Daily\n\nSay hello."),
	).toEqual({ state: "done", posted: ["hello from Juniper"] });
});
