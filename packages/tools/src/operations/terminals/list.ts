import { z } from "zod";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";

export const terminalsList = defineOperation({
	name: "terminals_list",
	cli: ["terminals", "list"],
	title: "List terminals",
	description:
		"List the live terminal sessions in a workspace (ids, titles, attach state). Use to discover a terminalId to terminals_send/terminals_read/terminals_wait/terminals_close against when you didn't keep the one agents_create returned. Omit hostId for a cloud workspace; for a host workspace, use hosts_list / workspaces_list to find the hostId.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		workspaceId: z
			.string()
			.uuid()
			.describe("Workspace UUID whose terminals to list."),
	}),
	async run(input, ctx) {
		const host = await ctx.workspaceHost(input.workspaceId, input.hostId);
		return host.terminal.list.query({ workspaceId: input.workspaceId });
	},
	summary: (output, input) =>
		`${output.sessions.length} terminal(s) in workspace ${input.workspaceId}`,
});
