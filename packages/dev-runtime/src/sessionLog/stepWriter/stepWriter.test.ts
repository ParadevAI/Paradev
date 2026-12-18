import { expect, test } from "bun:test";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { AppendInput, SessionLog } from "../sessionLog/sessionLog.ts";
import {
	createStepWriter,
	LEFT_OUT_OF_LOG,
	MAX_LOG_ENTRY_CHARS,
	STEP_OWNED_ELSEWHERE,
} from "./stepWriter.ts";

const text = (delta: string) =>
	({
		type: "message_update",
		assistantMessageEvent: { type: "text_delta", delta },
	}) as unknown as AgentSessionEvent;
const answered = {
	type: "message_end",
	message: { role: "assistant" },
} as unknown as AgentSessionEvent;
const toolStart = {
	type: "tool_execution_start",
	toolCallId: "call-1",
	toolName: "bash",
	args: { command: "ls" },
} as unknown as AgentSessionEvent;

test("writes one batch at each model answer, keyed by turn, step, attempt and batch", async () => {
	const appends: AppendInput[] = [];
	const log: SessionLog = {
		read: async () => [],
		append: async (input) => (appends.push(input), { duplicate: false }),
	};
	const writer = createStepWriter({ log, turnId: "t1", step: 2, attempt: 1 });
	await writer.event(text("Hel"));
	await writer.event(text("lo"));
	expect(appends).toEqual([]);
	await writer.event(answered);
	await writer.event(toolStart);
	await writer.flush();
	await writer.flush();
	expect(appends.map((a) => [a.stepKey, a.acp?.length])).toEqual([
		["t1:2:1:0", 2],
		["t1:2:1:1", 1],
	]);
	expect(appends[1]?.acp?.[0]).toMatchObject({
		sessionUpdate: "tool_call",
		toolCallId: "call-1",
	});
});

test("writes an entry too large for the log with its image left out, keeping its place in the session", async () => {
	const appends: AppendInput[] = [];
	const log: SessionLog = {
		read: async () => [],
		append: async (input) => (appends.push(input), { duplicate: false }),
	};
	const entry = {
		type: "message",
		id: "e3",
		parentId: "e2",
		timestamp: "2026-12-18T00:00:00.000Z",
		message: {
			role: "toolResult",
			toolCallId: "call-1",
			toolName: "read",
			content: [
				{ type: "text", text: "Read image file [image/png]" },
				{ type: "image", data: "A".repeat(1_600_000), mimeType: "image/png" },
			],
			isError: false,
			timestamp: 1,
		},
	};
	const writer = createStepWriter({
		log,
		turnId: "t1",
		step: 0,
		attempt: 0,
		transcript: () => [entry],
	});
	await writer.flush();
	const [written] = appends[0]?.transcript ?? [];
	expect(JSON.stringify(written).length).toBeLessThanOrEqual(
		MAX_LOG_ENTRY_CHARS,
	);
	expect(written).toMatchObject({
		type: "message",
		id: "e3",
		parentId: "e2",
		message: {
			role: "toolResult",
			toolCallId: "call-1",
			content: [
				{ type: "text", text: "Read image file [image/png]" },
				{ type: "text", text: LEFT_OUT_OF_LOG },
			],
		},
	});
});

test("fails when the log already has a batch of this attempt: another run owns the step", async () => {
	const keys = new Set(["t1:0:0:0"]);
	const log: SessionLog = {
		read: async () => [],
		append: async (input) => {
			const duplicate = keys.has(input.stepKey);
			keys.add(input.stepKey);
			return { duplicate };
		},
	};
	const writer = createStepWriter({ log, turnId: "t1", step: 0, attempt: 0 });
	writer.update({ sessionUpdate: "agent_message_chunk" } as never);
	await expect(writer.flush()).rejects.toThrow(STEP_OWNED_ELSEWHERE);
});

test("keeps a batch whose append failed and writes it again under the same key", async () => {
	const tried: AppendInput[] = [];
	const kept = new Set<string>();
	let fail = true;
	const log: SessionLog = {
		read: async () => [],
		append: async (input) => {
			tried.push(input);
			const duplicate = kept.has(input.stepKey);
			kept.add(input.stepKey);
			if (fail) throw new Error("connection reset");
			return { duplicate };
		},
	};
	const writer = createStepWriter({ log, turnId: "t1", step: 0, attempt: 0 });
	writer.update({ sessionUpdate: "agent_message_chunk", n: 1 } as never);
	await expect(writer.flush()).rejects.toThrow("connection reset");
	fail = false;
	writer.update({ sessionUpdate: "agent_message_chunk", n: 2 } as never);
	await writer.flush();
	expect(tried.map((a) => [a.stepKey, a.acp?.map((u) => u.n)])).toEqual([
		["t1:0:0:0", [1]],
		["t1:0:0:0", [1]],
		["t1:0:0:1", [2]],
	]);
});
