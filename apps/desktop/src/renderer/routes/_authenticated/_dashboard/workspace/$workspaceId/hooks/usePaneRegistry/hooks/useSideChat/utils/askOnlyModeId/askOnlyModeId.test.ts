import { expect, test } from "bun:test";
import { askOnlyModeId } from "./askOnlyModeId";

const modes = (...ids: string[]) => ids.map((id) => ({ id }));

test("picks the strictest ask-only mode, and none when the agent can only act freely", () => {
	expect(askOnlyModeId(modes("default", "bypassPermissions", "plan"))).toBe(
		"plan",
	);
	expect(askOnlyModeId(modes("agent-full-access", "read-only"))).toBe(
		"read-only",
	);
	expect(askOnlyModeId(modes("bypassPermissions", "default"))).toBe("default");
	expect(askOnlyModeId(modes("low", "high"))).toBeUndefined();
	expect(askOnlyModeId(undefined)).toBeUndefined();
});
