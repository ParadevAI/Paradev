import { expect, test } from "bun:test";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { assertAutomationUpdateTarget, automationAgentUpdate } from "./helpers";
import { NO_TARGET } from "./targetPlan";

test("an unrelated update cannot restore a stale agent over a concurrently saved model", () => {
	const concurrent = { agent: "codex", model: "gpt-6.3-astra" };
	const patch = automationAgentUpdate({}, concurrent.agent);
	expect(patch.agent).toBeUndefined();
	expect(patch.model).toBeUndefined();
});

test("a model-only update leaves the agent alone, including when clearing", () => {
	expect(automationAgentUpdate({ model: "opus" }, "claude")).toEqual({
		agent: undefined,
		model: "opus",
	});
	expect(automationAgentUpdate({ model: null }, "claude")).toEqual({
		agent: undefined,
		model: null,
	});
});

const existing = { ...NO_TARGET, agent: "claude" };
const cloud = { ...NO_TARGET, targetHostId: CLOUD_HOST_ID };
test("a missing automation stays not found when saving a cloud target", () => {
	expect(() =>
		assertAutomationUpdateTarget(existing, undefined, cloud, {}),
	).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
});
test("a cloud target cannot be saved against a concurrently changed agent", () => {
	expect(() =>
		assertAutomationUpdateTarget(
			existing,
			{ ...existing, agent: "custom" },
			cloud,
			{},
		),
	).toThrow(expect.objectContaining({ code: "CONFLICT" }));
});
test("a new workspace pin cannot be cleared by an unrelated edit", () => {
	expect(() =>
		assertAutomationUpdateTarget(
			existing,
			{ ...existing, v2WorkspaceId: "pinned" },
			existing,
			{},
		),
	).toThrow(expect.objectContaining({ code: "CONFLICT" }));
});
test("an agent change clears only an inherited model", () => {
	expect(automationAgentUpdate({ agent: "claude" }, "codex").model).toBeNull();
	expect(
		automationAgentUpdate({ agent: "claude" }, "claude").model,
	).toBeUndefined();
	expect(
		automationAgentUpdate({ agent: "claude", model: "sonnet" }, "codex").model,
	).toBe("sonnet");
});
