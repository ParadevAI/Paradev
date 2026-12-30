import { expect, test } from "bun:test";
import { CLOUD_AGENT_IDS } from "@superset/shared/cloud-agent-launch";
import { cloudAgentModes } from "./agent-modes";

test("offers an agent's chat modes, or none when it opens as a terminal", () => {
	expect(cloudAgentModes("claude", true)).toMatchObject([
		{
			surface: "chat",
			modes: expect.arrayContaining([
				{ id: "default", label: "Ask for approval" },
			]),
			defaultModeId: "bypassPermissions",
		},
	]);
	expect(cloudAgentModes("claude", false)).toMatchObject([
		{ surface: "terminal", modes: [], defaultModeId: null },
	]);
});

test("lists every cloud agent, and refuses one the cloud cannot run", () => {
	expect(
		cloudAgentModes(undefined, true).map((agent) => agent.presetId),
	).toEqual([...CLOUD_AGENT_IDS]);
	expect(() => cloudAgentModes("opencode", true)).toThrow("Unknown agent");
});
