import { boolean, string, table } from "@superset/cli-framework";
import { agentsList } from "@superset/tools/operations/agents/list";
import { command } from "../../../lib/command";
import { requireHostTarget } from "../../../lib/host-target";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "List configured agents on a host, excluding retired presets",
	options: {
		host: string().desc("Target host machineId (required unless --local)"),
		local: boolean().desc("Target this machine (required unless --host)"),
	},
	display: (data) =>
		table(
			(data ?? []) as Record<string, unknown>[],
			["label", "presetId", "command", "id"],
			["LABEL", "PRESET", "COMMAND", "ID"],
		),
	run: async ({ ctx, options }) => {
		const flags = {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		};
		const hostId = requireHostTarget(flags);
		return runOperation(
			agentsList,
			{ hostId },
			createCliToolContext(ctx, flags),
		);
	},
});
