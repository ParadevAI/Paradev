import { z } from "zod";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { HOST_HINT, requireCloudUnlessHost } from "./require-cloud";

export const workspacesOpen = defineOperation({
	name: "workspaces_open",
	cli: ["workspaces", "open"],
	title: "Workspace desktop link",
	description:
		"Resolve a workspace's name and its desktop deep link (`url`, paradev://…), which opens it in the Paradev desktop app when the user clicks it. It opens nothing itself and never wakes a cloud workspace. Omit hostId for a cloud workspace.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		id: z.string().min(1).describe("Workspace UUID."),
	}),
	async run(input, ctx) {
		const workspace = await findWorkspace(ctx, input.id, input.hostId);
		return {
			id: workspace.id,
			name: workspace.name,
			url: `paradev://v2-workspace/${workspace.id}`,
		};
	},
});

/** A cloud workspace's name comes from the API, so its sandbox stays asleep. */
async function findWorkspace(
	ctx: ToolContext,
	id: string,
	hostId: string | undefined,
): Promise<{ id: string; name: string }> {
	if (hostId) {
		const host = await ctx.host(hostId);
		const row = (await host.workspace.list.query()).find(
			(candidate) => candidate.id === id,
		);
		if (!row) {
			throw new ToolError(
				`Workspace not found on host ${hostId}: ${id}`,
				HOST_HINT,
			);
		}
		return row;
	}
	await requireCloudUnlessHost(ctx, hostId);
	const row = (
		await ctx.api.cloudWorkspace.list.query({
			organizationId: ctx.organizationId,
		})
	).find((candidate) => candidate.id === id);
	if (!row) {
		throw new ToolError(
			`No cloud workspace ${id} in this organization`,
			HOST_HINT,
		);
	}
	return row;
}
