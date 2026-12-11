import { expect, test } from "bun:test";
import { chatSessionLines, readChatTerminalText } from "./chat-session-text";

test("keeps a streamed item's latest text and drops repeated states", () => {
	const session = (status: string) => ({
		event: { type: "session", session: { harness: "claude", status } },
	});
	const agent = (text: string) => ({
		event: { type: "item", item: { id: "m1", kind: "agent_message", text } },
	});
	expect(
		chatSessionLines([
			session("running"),
			session("running"),
			agent(""),
			agent("done"),
			session("idle"),
		]),
	).toEqual([
		"[session] claude: running",
		"[agent] done",
		"[session] claude: idle",
	]);
});

test("reads a chat's last lines by its terminal id, and nothing for a terminal that is not a chat", async () => {
	const read = (terminalId: string) =>
		readChatTerminalText({
			terminalId,
			maxLines: 2,
			listBindings: async () => [{ terminalId: "t1", chatSessionId: "c1" }],
			readSession: async () => ({
				ok: true,
				envelopes: [
					{
						event: {
							type: "item",
							item: { id: "m1", kind: "agent_message", text: "a\nb\nc" },
						},
					},
				],
			}),
		});
	expect(await read("t1")).toEqual({
		terminalId: "t1",
		chatSessionId: "c1",
		text: "b\nc",
	});
	expect(await read("t2")).toBeNull();
});
