import { CLIError, string } from "@superset/cli-framework";
import {
	automationsTriggerOptions,
	TRIGGER_OPTION_GROUPS,
} from "@superset/tools/operations/automations/trigger-options";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"List the values an event trigger can filter on (Slack channels, GitHub repos, Linear teams, ...)",
	options: {
		group: string()
			.required()
			.desc(`Provider option group: ${TRIGGER_OPTION_GROUPS.join(", ")}`),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		const group = TRIGGER_OPTION_GROUPS.find(
			(candidate) => candidate === options.group,
		);
		if (!group) {
			throw new CLIError(
				`Unknown option group "${options.group}"`,
				`Pick one of: ${TRIGGER_OPTION_GROUPS.join(", ")}`,
			);
		}
		return runOperation(automationsTriggerOptions, { group }, tools);
	},
});
