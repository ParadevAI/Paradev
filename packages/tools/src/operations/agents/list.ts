import { isRetiredAgentPreset } from "@superset/shared/host-agent-presets";
import { z } from "zod";
import { defineOperation } from "../../operation";

export const agentsList = defineOperation({
	name: "agents_list",
	cli: ["agents", "list"],
	title: "List agents",
	description:
		"List terminal-agent instances configured on a host (the rows in Settings → Agents on that machine). Returns each row with its instance UUID, presetId, label, command, args, and env. Use to find an `agent` value for `agents_create` or to confirm what's installed before launching.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: z
			.string()
			.min(1)
			.describe(
				"Host machineId to query. See `hosts_list` to enumerate accessible hosts.",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.host(input.hostId);
		const configs = await host.settings.agentConfigs.list.query();
		return configs.filter((config) => !isRetiredAgentPreset(config.presetId));
	},
});
