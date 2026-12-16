import { expect, test } from "bun:test";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { AppendInput, SessionLog } from "../sessionLog/sessionLog.ts";
import { createStepWriter } from "./stepWriter.ts";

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
