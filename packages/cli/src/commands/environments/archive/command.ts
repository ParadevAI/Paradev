import { boolean, positional } from "@superset/cli-framework";
import { environmentsArchive } from "@superset/tools/operations/environments/archive";
import { resolveEnvironment } from "@superset/tools/operations/environments/lib/resolve-environment";
import { command } from "../../../lib/command";
import { confirmByName } from "../../../lib/environments";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	sandbox: false,
	description:
		"Archive an environment; its snapshot is deleted and no new workspace can start from it",
	args: [positional("environment").required().desc("Environment ID")],
	options: {
		yes: boolean().desc("Archive without asking; required without a terminal"),
	},
	run: async ({ ctx, args, options }) => {
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		const environment = await resolveEnvironment(
			tools.api,
			tools.organizationId,
			args.environment as string,
		);
		await confirmByName({
			name: environment.name,
			consequence: `Archiving ${environment.name} deletes its snapshot and cannot be undone`,
			yes: options.yes,
			rerun: `paradev environments archive ${environment.id}`,
		});
		return runOperation(
			environmentsArchive,
			{ environmentId: environment.id, confirm: true },
			tools,
		);
	},
});
