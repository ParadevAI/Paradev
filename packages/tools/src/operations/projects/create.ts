import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";

export const projectsCreate = defineOperation({
	name: "projects_create",
	cli: ["projects", "create"],
	title: "Create project",
	description:
		"Create a project on a host, either by cloning a git remote into a parent directory or by importing a repo that already exists on that host. Pass exactly one of cloneUrl (with parentDir) or repoPath. Use hosts_list to get the hostId and projects_list first to check the project is not already set up there.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		hostId: z
			.string()
			.min(1)
			.describe(
				"Host machineId to create the project on. See `hosts_list` to enumerate accessible hosts.",
			),
		name: z.string().min(1).describe("Project name."),
		cloneUrl: z
			.string()
			.min(1)
			.optional()
			.describe("Git remote URL to clone. Requires parentDir."),
		parentDir: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Directory on the host that the cloned repo lands in. Only with cloneUrl.",
			),
		repoPath: z
			.string()
			.min(1)
			.optional()
			.describe("Path of an existing git repo on the host to import."),
	}),
	async run(input, ctx) {
		if (Boolean(input.cloneUrl) === Boolean(input.repoPath)) {
			throw new ToolError(
				"Specify exactly one of cloneUrl or repoPath",
				"Pass cloneUrl with parentDir to clone, or repoPath to import an existing repo",
			);
		}
		if (input.cloneUrl && !input.parentDir) {
			throw new ToolError(
				"cloneUrl requires parentDir",
				"Pass the directory the repo should be cloned into",
			);
		}
		if (input.repoPath && input.parentDir) {
			throw new ToolError(
				"parentDir cannot be used with repoPath",
				"repoPath takes the full repo path",
			);
		}
		const mode =
			input.cloneUrl && input.parentDir
				? {
						kind: "clone" as const,
						parentDir: input.parentDir,
						url: input.cloneUrl,
					}
				: { kind: "importLocal" as const, repoPath: input.repoPath as string };
		const host = await ctx.host(input.hostId);
		return host.project.create.mutate({ name: input.name, mode });
	},
	summary(_output, input) {
		return `Created project "${input.name}" on host ${input.hostId}`;
	},
});
