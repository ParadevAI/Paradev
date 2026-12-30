import { expect, test } from "bun:test";
import { agentAttentionMessage } from "./agent-attention";

test("the text names a known agent and falls back for one it does not know", () => {
	const text = (agentId?: string) =>
		agentAttentionMessage({ reason: "needs_input", agentId }).message;
	expect(text("codex")).toBe("Codex needs your answer or approval");
	expect(text("custom:thing")).toBe("Your agent needs your answer or approval");
	expect(text()).toBe("Your agent needs your answer or approval");
});
