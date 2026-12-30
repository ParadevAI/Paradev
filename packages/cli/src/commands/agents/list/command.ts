import { boolean, string, table } from "@superset/cli-framework";
import { agentsList } from "@superset/tools/operations/agents/list";
import { command } from "../../../lib/command";
import { requireHostTarget } from "../../../lib/host-target";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

interface ListedAgent {
	modes?: { id: string }[];
	defaultModeId?: string | null;
}

function modesCell({ modes = [], defaultModeId }: ListedAgent): string {
	return modes
		.map(({ id }) => (id === defaultModeId ? `${id} (default)` : id))
		.join(", ");
}

export default command({
	description:
		"List configured agents and the permission modes they offer, excluding retired presets",
	options: {
		host: string().desc(
			"Target host machineId, or `cloud` for the agents of a new cloud workspace (required unless --local)",
		),
		local: boolean().desc("Target this machine (required unless --host)"),
	},
	display: (data) =>
		table(
			((data ?? []) as ListedAgent[]).map((agent) => ({
				...agent,
				modes: modesCell(agent),
			})),
			["label", "presetId", "command", "id", "modes"],
			["LABEL", "PRESET", "COMMAND", "ID", "MODES"],
			[60, 60, 60, 60, 100],
		),
	run: async ({ ctx, options }) => {
		const flags = {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		};
		const hostId = requireHostTarget(flags);
		return runOperation(
			agentsList,
			{ hostId: hostId === "cloud" ? undefined : hostId },
			createCliToolContext(ctx, flags),
		);
	},
});
