import { expect, test } from "bun:test";
import { automationAgentUpdate } from "./helpers";

test("an unrelated update cannot restore a stale agent over a concurrently saved model", () => {
	const concurrent = { agent: "codex", model: "gpt-6.3-astra" };
	const patch = automationAgentUpdate({});
	expect({ ...concurrent, ...patch }).toEqual(concurrent);
});

test("a model-only update leaves the agent alone, including when clearing", () => {
	expect(automationAgentUpdate({ model: "opus" })).toEqual({ model: "opus" });
	expect(automationAgentUpdate({ model: null })).toEqual({ model: null });
});
