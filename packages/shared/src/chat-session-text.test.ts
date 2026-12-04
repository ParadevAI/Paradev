import { expect, test } from "bun:test";
import { chatSessionLines } from "./chat-session-text";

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
