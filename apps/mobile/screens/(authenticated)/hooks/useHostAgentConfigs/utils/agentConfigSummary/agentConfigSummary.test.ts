import { expect, test } from "bun:test";
import { agentConfigSummary } from "./agentConfigSummary";

test("the kept agent config has no env, command or launch arguments", () => {
	const kept = agentConfigSummary({
		id: "config-1",
		presetId: "claude",
		iconId: null,
		label: "Claude (work)",
		command: "ANTHROPIC_API_KEY=sk-inline-secret claude --verbose",
		order: 0,
		env: { ANTHROPIC_API_KEY: "sk-env-secret" },
		args: ["--verbose"],
	} as Parameters<typeof agentConfigSummary>[0]);
	expect(kept).toEqual({
		id: "config-1",
		presetId: "claude",
		launchPresetId: "claude",
		iconId: null,
		label: "Claude (work)",
		order: 0,
	});
	const persisted = JSON.stringify(kept);
	expect(persisted).not.toContain("secret");
	expect(persisted).not.toContain("ANTHROPIC_API_KEY");
});
