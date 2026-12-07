import { boolean, positional, string } from "@superset/cli-framework";
import { resolveEnvironment } from "@superset/tools/operations/environments/lib/resolve-environment";
import { environmentsReplace } from "@superset/tools/operations/environments/replace";
import { command } from "../../../lib/command";
import { confirmByName } from "../../../lib/environments";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	sandbox: false,
	description:
		"Replace an environment's snapshot with a ready cloud workspace, keeping its name and variables; restarts the workspace",
	args: [positional("environment").required().desc("Environment ID")],
	options: {
		workspace: string().required().desc("Cloud workspace ID"),
		scope: string()
			.enum("organization", "personal")
			.desc("Also change who can use it"),
		yes: boolean().desc("Replace without asking; required without a terminal"),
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
			consequence: `Replacing ${environment.name} deletes the snapshot its new workspaces fork from and cannot be undone`,
			yes: options.yes,
			rerun: `paradev environments replace ${environment.id} --workspace ${options.workspace}`,
		});
		return runOperation(
			environmentsReplace,
			{
				environmentId: environment.id,
				workspaceId: options.workspace,
				scope: options.scope ?? undefined,
				confirm: true,
			},
			tools,
		);
	},
});
