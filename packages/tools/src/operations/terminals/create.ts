import { z } from "zod";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";

export const terminalsCreate = defineOperation({
	name: "terminals_create",
	cli: ["terminals", "create"],
	title: "Create terminal",
	description:
		"Create a terminal session in an existing workspace on its host: opens a fresh PTY in the worktree. Omit hostId for a cloud workspace; for a host workspace, use hosts_list / workspaces_list to find the hostId. Pass `command` to run a one-off shell command, or omit it to open an interactive shell. For create-and-run in a single call, pass `command` to workspaces_create instead.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: z
			.string()
			.uuid()
			.describe("Workspace UUID to create the terminal in."),
		command: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Shell command to run in the terminal. Omit to open an interactive shell.",
			),
		cwd: z
			.string()
			.optional()
			.describe(
				"Working directory for the terminal (defaults to the worktree).",
			),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		return host.terminal.createSession.mutate({
			workspaceId: input.workspaceId,
			initialCommand: input.command,
			cwd: input.cwd,
		});
	},
	summary: (output, input) =>
		`Created terminal ${output.terminalId} in workspace ${input.workspaceId}`,
});
