import { boolean, CLIError, string } from "@superset/cli-framework";
import { projectsCreate } from "@superset/tools/operations/projects/create";
import { command } from "../../../lib/command";
import { requireHostTarget } from "../../../lib/host-target";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Create a project on a host",
	options: {
		host: string().desc("Target host machineId (required unless --local)"),
		local: boolean().desc("Target this machine (required unless --host)"),
		name: string().required().desc("Project name"),
		clone: string().desc(
			"Git remote URL to clone (requires --parent-dir). Mutually exclusive with --import",
		),
		parentDir: string().desc(
			"Parent directory the cloned repo lands in (required with --clone)",
		),
		import: string().desc(
			"Existing local repo path on the target host. Mutually exclusive with --clone",
		),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});

		if (Boolean(options.clone) === Boolean(options.import)) {
			throw new CLIError(
				"Specify exactly one of --clone or --import",
				"Use --clone <url> --parent-dir <path> or --import <path>",
			);
		}
		if (options.clone && !options.parentDir) {
			throw new CLIError(
				"--clone requires --parent-dir",
				"Pass --parent-dir <path> alongside --clone",
			);
		}
		if (options.import && options.parentDir) {
			throw new CLIError(
				"--parent-dir cannot be used with --import",
				"--import takes the full repo path",
			);
		}

		const hostId = requireHostTarget({
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});

		return runOperation(
			projectsCreate,
			{
				hostId,
				name: options.name,
				cloneUrl: options.clone ?? undefined,
				parentDir: options.parentDir ?? undefined,
				repoPath: options.import ?? undefined,
			},
			tools,
		);
	},
});
