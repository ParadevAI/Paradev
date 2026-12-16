import { describe, expect, it } from "bun:test";
import type { HostAgentConfig } from "@superset/host-service/settings";
import { syncLinkedPresetCommands } from "./syncLinkedPresetCommands";

const CLAUDE: HostAgentConfig = {
	id: "0a1b2c3d-4e5f-4a6b-8c7d-000000000001",
	presetId: "claude",
	iconId: null,
	label: "Claude Code",
	command: "claude",
	args: ["--dangerously-skip-permissions"],
	promptTransport: "argv",
	promptArgs: [],
	resumeArgs: [],
	forkArgs: [],
	env: { CLAUDE_CODE_THINKING_DISPLAY: "omitted" },
	order: 0,
};

const COMMAND =
	"CLAUDE_CODE_THINKING_DISPLAY=omitted claude --dangerously-skip-permissions";

describe("syncLinkedPresetCommands", () => {
	it("gives the agent's command to the scripts linked to it, and to no other", () => {
		const changes: Record<string, string[]> = {};

		syncLinkedPresetCommands(
			[
				{ id: "by-config-id", agentId: CLAUDE.id, commands: ["claude"] },
				{ id: "by-preset-id", agentId: "claude", commands: ["claude"] },
				{ id: "up-to-date", agentId: CLAUDE.id, commands: [COMMAND] },
				{ id: "other-agent", agentId: "codex", commands: ["codex"] },
				{ id: "plain-script", commands: ["bun dev"] },
			],
			CLAUDE,
			(presetId, commands) => {
				changes[presetId] = commands;
			},
		);

		expect(changes).toEqual({
			"by-config-id": [COMMAND],
			"by-preset-id": [COMMAND],
		});
	});
});
