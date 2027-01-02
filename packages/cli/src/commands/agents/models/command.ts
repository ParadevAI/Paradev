import { boolean, string, table } from "@superset/cli-framework";
import { agentsModels } from "@superset/tools/operations/agents/models";
import { command } from "../../../lib/command";
import { requireHostTarget } from "../../../lib/host-target";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

type ModelsOutput = Awaited<ReturnType<typeof agentsModels.run>>;

export default command({
	description: "List an agent's models and the efforts each one takes",
	options: {
		agent: string()
			.required()
			.desc("Agent preset id (e.g. `claude`) or HostAgentConfig instance UUID"),
		surface: string()
			.enum("terminal", "chat")
			.desc(
				"List models for a terminal or a chat launch (default: follow the chat setting)",
			),
		host: string().desc("Target host machineId (required unless --local)"),
		local: boolean().desc("Target this machine (required unless --host)"),
	},
	display: (data) => {
		const output = data as ModelsOutput;
		const rows = table(
			output.models.map((model) => ({
				id:
					model.id === output.defaultModel ? `${model.id} (default)` : model.id,
				label: model.label,
				efforts: model.efforts.join(", ") || "-",
			})),
			["id", "label", "efforts"],
			["MODEL", "LABEL", "EFFORTS"],
			[Number.MAX_SAFE_INTEGER, 60, Number.MAX_SAFE_INTEGER],
		);
		if (output.availability === "reported") return rows;
		return `${rows}\n\n${output.agent} did not report its models, so this is Paradev's bundled list and may not match what the agent accepts.`;
	},
	run: async ({ ctx, options }) => {
		const flags = {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		};
		const hostId = requireHostTarget(flags);
		return runOperation(
			agentsModels,
			{
				hostId,
				agent: options.agent,
				surface: options.surface ?? undefined,
			},
			createCliToolContext(ctx, flags),
		);
	},
});
