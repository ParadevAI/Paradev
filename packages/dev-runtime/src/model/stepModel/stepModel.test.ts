import { expect, test } from "bun:test";
import type { BoxHost } from "../../boxHost/index.ts";
import type { ChatActions } from "../../chatTools/index.ts";
import { buildDevDefinition } from "../../definition/index.ts";
import { runTurnStep } from "../../runTurnStep/index.ts";
import type { AppendInput, SessionLog } from "../../sessionLog/index.ts";
import { DEFAULT_TIERS } from "../defaults/index.ts";
import { createStepModel } from "./stepModel.ts";

test("the scripted step model posts its updates, then replies to the prompt", async () => {
	const appends: AppendInput[] = [];
	const log: SessionLog = {
		read: async () => [],
		append: async (input) => (appends.push(input), { duplicate: false }),
	};
	const posted: string[] = [];
	const chat = {
		reply: async (text: string) => {
			posted.push(`reply: ${text}`);
		},
		sendUpdate: async (text: string) => {
			posted.push(`update: ${text}`);
		},
	} as unknown as ChatActions;
	const model = await createStepModel({
		tiers: DEFAULT_TIERS,
		gatewayKey: null,
		script: { reply: (prompt) => `You said ${prompt}`, updates: 2 },
	});
	const result = await runTurnStep({
		turn: { id: "turn-1", step: 0, attempt: 1, input: "hi", startedAtMs: 0 },
		session: { id: "1f0e9c7a-2b3d-4e5f-8a9b-0c1d2e3f4a5b" },
		definition: buildDevDefinition({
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
		}),
		prompt: { preamble: () => "", sections: () => [] },
		sessionLog: log,
		boxHost: {} as BoxHost,
		chatActions: chat,
		model,
	});
	expect(result.state).toBe("done");
	expect(posted).toEqual([
		"update: Working (1)",
		"update: Working (2)",
		"reply: You said hi",
	]);
});
