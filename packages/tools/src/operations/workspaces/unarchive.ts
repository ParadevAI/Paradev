import { TRPCClientError } from "@trpc/client";
import { z } from "zod";
import type { HostClient } from "../../context";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";

type UnarchiveClient = {
	workspace: {
		get: Pick<HostClient["workspace"]["get"], "query">;
		unarchive: Pick<HostClient["workspace"]["unarchive"], "mutate">;
	};
};

export const workspacesUnarchive = defineOperation({
	name: "workspaces_unarchive",
	cli: ["workspaces", "unarchive"],
	title: "Restore workspace",
	description:
		"Restore an archived workspace (see workspaces_list with archived). Without hostId it is a cloud workspace removed with workspaces_delete: within 7 days of archiving it keeps its disk; after that it starts fresh from its environment. With hostId it is a workspace archived from the desktop on that host, which returns to the sidebar and runs setup again if its teardown already ran; one that workspaces_delete removed from a host cannot be restored. `unarchived: false` means it was not archived.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		id: z
			.string()
			.min(1)
			.describe("Workspace UUID (see workspaces_list with archived)."),
		hostId: hostIdInput,
	}),
	async run(input, ctx) {
		if (input.hostId) {
			const host = await ctx.host(input.hostId);
			return {
				id: input.id,
				unarchived: await unarchiveOnHost(host, input.id, input.hostId),
			};
		}
		const { unarchived } = await ctx.api.cloudWorkspace.unarchive.mutate({
			id: input.id,
		});
		return { id: input.id, unarchived };
	},
	summary: ({ id, unarchived }) =>
		unarchived ? `Restored workspace ${id}` : `Workspace ${id} is not archived`,
});

export async function unarchiveOnHost(
	client: UnarchiveClient,
	id: string,
	hostId: string,
): Promise<boolean> {
	let row: { archivedAt: unknown; archiveReason?: string | null };
	try {
		row = await client.workspace.get.query({ id });
	} catch (error) {
		if (isNotFound(error)) {
			throw new ToolError(
				`No workspace ${id} on host ${hostId}`,
				"List archived workspaces with workspaces_list and archived",
			);
		}
		throw error;
	}
	if (row.archivedAt == null) return false;
	if (row.archiveReason !== "user") {
		throw new ToolError(
			`Workspace ${id} was deleted and cannot be restored`,
			"Create a new workspace on its branch instead",
		);
	}
	try {
		await client.workspace.unarchive.mutate({
			workspaceId: id,
			source: "tools",
		});
	} catch (error) {
		if (isNotFound(error) && /procedure/i.test(error.message)) {
			throw new ToolError(
				`Host ${hostId} is too old to restore archived workspaces`,
				"Update the desktop app on that machine",
			);
		}
		throw error;
	}
	return true;
}

function isNotFound(error: unknown): error is TRPCClientError<never> {
	return error instanceof TRPCClientError && error.data?.code === "NOT_FOUND";
}
