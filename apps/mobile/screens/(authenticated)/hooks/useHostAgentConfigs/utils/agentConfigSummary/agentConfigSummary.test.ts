import { expect, test } from "bun:test";
import { agentConfigSummary } from "./agentConfigSummary";

test("the kept agent config has no env or launch arguments", () => {
	const kept = agentConfigSummary({
		id: "config-1",
		presetId: "claude",
		iconId: null,
		label: "Claude (work)",
		command: "claude",
		order: 0,
		env: { ANTHROPIC_API_KEY: "secret" },
		args: ["--verbose"],
	} as Parameters<typeof agentConfigSummary>[0]);
	expect(kept).toEqual({
		id: "config-1",
		presetId: "claude",
		iconId: null,
		label: "Claude (work)",
		command: "claude",
		order: 0,
	});
	expect(JSON.stringify(kept)).not.toContain("secret");
});
