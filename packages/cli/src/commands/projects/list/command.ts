import { boolean, string, table } from "@superset/cli-framework";
import { getHostId } from "@superset/shared/host-info";
import { projectsList } from "@superset/tools/operations/projects/list";
import { command } from "../../../lib/command";
import { resolveHostFilter } from "../../../lib/host-target";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "List projects on a host (default: this machine)",
	display: (data) =>
		table(
			data as Record<string, unknown>[],
			["name", "repo", "path", "id"],
			["NAME", "REPO", "PATH", "ID"],
		),
	options: {
		host: string().desc("List projects on a specific host machineId"),
		local: boolean().desc("List projects on this machine (the default)"),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		const hostId =
			resolveHostFilter({
				host: options.host ?? undefined,
				local: options.local ?? undefined,
			}) ?? getHostId();

		const { data: projects } = await runOperation(
			projectsList,
			{ hostId },
			tools,
		);

		return projects
			.map((project) => ({
				name: project.name,
				repo: project.repoUrl ?? "-",
				path: project.repoPath,
				id: project.id,
			}))
			.sort((a, b) => a.name.localeCompare(b.name));
	},
});
