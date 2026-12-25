import {
	chatLaunchPresetId,
	getAgentEfforts,
	resolveAgentLaunchPresetId,
} from "@superset/shared/agent-models";
import { isRetiredAgentPreset } from "@superset/shared/host-agent-presets";
import { z } from "zod";
import { ToolError } from "../../errors";
import { resolveAgentSurface } from "../../lib/agent-surface";
import { defineOperation } from "../../operation";

export const agentsModels = defineOperation({
	name: "agents_models",
	cli: ["agents", "models"],
	title: "List agent models",
	description:
		"List the models an agent offers on a host, each with the effort levels it accepts. Use it to check a `model` or `effort` value before agents_create. `availability: reported` means the agent listed the models itself; `unknown` means a bundled list that the agent may not fully support. Pass the same `surface` as the launch: a chat and a terminal can offer different models. Omit it to follow the user's chat setting, like agents_create.",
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
		agent: z
			.string()
			.min(1)
			.describe(
				"Agent preset id (e.g. `claude`, `codex`) or HostAgentConfig instance UUID.",
			),
		surface: z
			.enum(["terminal", "chat"])
			.optional()
			.describe(
				"List the models for a terminal or a chat launch. Omit to follow the chat setting.",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.host(input.hostId);
		const surface = input.surface ?? (await resolveAgentSurface(ctx.api));
		const configs = (await host.settings.agentConfigs.list.query()).filter(
			(config) => !isRetiredAgentPreset(config.presetId),
		);
		const config = configs.find(
			(config) => config.id === input.agent || config.presetId === input.agent,
		);
		if (!config) {
			const known = [...new Set(configs.map((config) => config.presetId))];
			throw new ToolError(
				`No agent "${input.agent}" on this host. Configured agents: ${known.join(", ")}.`,
			);
		}
		const presetId =
			surface === "chat"
				? chatLaunchPresetId(config)
				: resolveAgentLaunchPresetId(config.presetId, config.command);
		const catalog = await host.agents.models.query({
			agent: input.agent,
			surface,
		});
		return {
			agent: input.agent,
			surface,
			availability: catalog.availability,
			defaultModel: catalog.defaultModel?.id ?? null,
			models: catalog.models.map((model) => ({
				id: model.id,
				label: model.label,
				efforts:
					model.efforts?.length === 0
						? []
						: getAgentEfforts(presetId, model.id, model.efforts).map(
								(effort) => effort.id,
							),
			})),
		};
	},
	summary: (output) =>
		output.models.length === 0
			? `${output.agent} lists no models for a ${output.surface} launch.`
			: output.models
					.map((model) =>
						[
							model.id,
							model.id === output.defaultModel ? "(default)" : "",
							model.efforts.length
								? `efforts: ${model.efforts.join(", ")}`
								: "",
						]
							.filter(Boolean)
							.join("  "),
					)
					.join("\n"),
});
