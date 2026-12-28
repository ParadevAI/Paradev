import { expect, test } from "bun:test";
import type { HostClient } from "@superset_sh/harness/embed";
import type { ChatActions } from "../../chatTools/index.ts";
import { buildDevDefinition } from "../../definition/index.ts";
import { DEFAULT_TIERS } from "../../model/defaults/index.ts";
import { createStepModel } from "../../model/stepModel/index.ts";
import { turnInput } from "../../prompt/turnInput/index.ts";
import type { SessionLog, TranscriptRow } from "../../sessionLog/index.ts";
import { runTurnStep, type TurnStepInput } from "../runTurnStep.ts";
import { writeHandoverNote } from "./handoverNote.ts";

const NOTE = "Handover: Alice likes green tea.";

function memoryLog() {
	const rows: TranscriptRow[] = [];
	const log: SessionLog = {
		read: async () => rows,
		append: async (input) => {
			for (const entry of input.transcript ?? [])
				rows.push({ seq: rows.length + 1, stepKey: input.stepKey, entry });
			return { duplicate: false };
		},
	};
	return { log, rows };
}

test("past the limit a turn's session hands over, and the next session's first turn starts from the note", async () => {
	const replies: string[] = [];
	const chat = {
		reply: async (text: string) => {
			replies.push(text);
		},
	} as unknown as ChatActions;
	const model = await createStepModel({
		tiers: DEFAULT_TIERS,
		gatewayKey: null,
		script: {
			reply: (prompt) =>
				prompt.includes(NOTE) ? "You like green tea." : "I don't know yet.",
			handover: NOTE,
		},
	});
	const step = (
		id: string,
		sessionId: string,
		log: SessionLog,
		input: string,
	): TurnStepInput => ({
		turn: { id, step: 0, attempt: 1, input, startedAtMs: 0 },
		session: { id: sessionId },
		definition: buildDevDefinition({
			devId: "dev-1",
			chatId: "chat-1",
			dev: { kind: "custom", name: "Juniper", description: "" },
			groupName: null,
			ownerName: "Alice",
			ownerOneToOne: true,
			devAsk: false,
			apps: [],
			skills: [],
			dailyTokens: 1_000_000,
		}),
		prompt: { preamble: () => "", sections: () => [] },
		sessionLog: log,
		box: {} as HostClient,
		chatActions: chat,
		model,
		rollover: { tokens: 1, windowShare: 1, compactions: 99 },
	});

	const first = memoryLog();
	const ended = await runTurnStep(
		step(
			"turn-1",
			"9a1e2b3c-4d5e-4f60-8a7b-1c2d3e4f5a6b",
			first.log,
			"I like green tea",
		),
	);
	expect(ended).toMatchObject({ state: "done", rollover: "context" });

	const handover = await writeHandoverNote({
		sessionId: "9a1e2b3c-4d5e-4f60-8a7b-1c2d3e4f5a6b",
		entries: first.rows.map((row) => row.entry),
		model,
		prompt: { preamble: () => "", sections: () => [] },
	});
	expect(handover.note).toBe(NOTE);
	expect(handover.models[0]?.outputTokens).toBeGreaterThan(0);

	const next = memoryLog();
	await runTurnStep(
		step(
			"turn-2",
			"0b2f3c4d-5e6f-4a70-9b8c-2d3e4f5a6b7c",
			next.log,
			turnInput(
				"## New message\nWhat do I like?",
				{ recent: [], roster: "- Alice" },
				{ fresh: true, handover: handover.note },
			),
		),
	);
	expect(replies).toEqual(["I don't know yet.", "You like green tea."]);
});
