import { isRetiredAgentPreset } from "@superset/shared/host-agent-presets";
import { z } from "zod";
import { defineOperation } from "../../operation";
import { callModes, lacksModes } from "./inputs";

export const agentsList = defineOperation({
	name: "agents_list",
	cli: ["agents", "list"],
	title: "List agents",
	description:
		"List terminal-agent instances configured on a host, excluding retired presets. Returns each listed instance with its instance UUID, presetId, label, command, args, and env, plus the permission `modes` it offers (id, label, and a description when the agent has one) and `defaultModeId`, the one a launch without a `mode` asks for. A host too old to report modes leaves both out. Without hostId, lists the agents a new cloud workspace can launch, with their modes. Use to find an `agent` and `mode` for `agents_create`, `sessions_create` or `workspaces_create`, or to confirm what's installed before launching.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Host machineId to query. See `hosts_list` to enumerate accessible hosts. Omit for the agents of a new cloud workspace.",
			),
	}),
	async run(input, ctx) {
		if (!input.hostId) {
			return callModes("api", () =>
				ctx.api.cloudWorkspace.agentModes.query({
					organizationId: ctx.organizationId,
				}),
			);
		}
		const host = await ctx.host(input.hostId);
		const [configs, offered] = await Promise.all([
			host.settings.agentConfigs.list.query(),
			host.agents.modes.query({ surface: "chat" }).catch((error: unknown) => {
				if (lacksModes(error)) return [];
				throw error;
			}),
		]);
		return configs
			.filter((config) => !isRetiredAgentPreset(config.presetId))
			.map((config) => {
				const own = offered.find((entry) => entry.agentId === config.id);
				return own
					? { ...config, modes: own.modes, defaultModeId: own.defaultModeId }
					: config;
			});
	},
});
