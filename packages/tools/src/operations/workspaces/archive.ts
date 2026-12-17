import { rawErrorMessage } from "@superset/i18n/errors";
import { TRPCClientError } from "@trpc/client";
import type { HostClient } from "../../context";
import { defineOperation } from "../../operation";
import { runWorkspaceBatch, workspaceBatchInput } from "./delete";
import type { HostBatchOutcome } from "./delete-on-host";

type ArchiveClient = {
	workspace: { archive: Pick<HostClient["workspace"]["archive"], "mutate"> };
};

export const workspacesArchive = defineOperation({
	name: "workspaces_archive",
	cli: ["workspaces", "archive"],
	title: "Archive workspace",
	description:
		"Archive workspaces by UUID; each id is reported in `deleted` (the archived ids), `notFound` or `failed`, and one failure does not stop the rest. The call fails when no workspace was archived. Without hostId they are cloud workspaces: the sandbox stops within a minute, which is what stops it billing (nothing else does, including leaving it idle), and is deleted with everything inside after 7 days, so push or save work first. With hostId the workspace leaves the sidebar, and a minute later its teardown runs (not for a workspace on the project's own checkout) and its chats and terminals stop (a terminal open in a window stops once closed); the host deletes it after its retention setting (3 days by default), keeps its branch and saves its uncommitted changes (not gitignored files) to the ref refs/paradev/archived/<workspace-id>; a session with unsaved work stays archived. workspaces_unarchive restores either kind; workspaces_delete removes a host workspace now.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: workspaceBatchInput,
	run: (input, ctx) => runWorkspaceBatch(input, ctx, archiveOnHost),
});

export async function archiveOnHost(
	client: ArchiveClient,
	ids: string[],
): Promise<HostBatchOutcome[]> {
	const outcomes: HostBatchOutcome[] = [];
	for (const id of ids) {
		outcomes.push(await archiveOne(client, id));
	}
	return outcomes;
}

async function archiveOne(
	client: ArchiveClient,
	id: string,
): Promise<HostBatchOutcome> {
	try {
		await client.workspace.archive.mutate({ workspaceId: id, source: "tools" });
		return { id, status: "deleted", warnings: [] };
	} catch (error) {
		const reason = rawErrorMessage(error);
		if (
			!(error instanceof TRPCClientError) ||
			error.data?.code !== "NOT_FOUND"
		) {
			return { id, status: "failed", reason };
		}
		if (/procedure/i.test(reason)) {
			return {
				id,
				status: "failed",
				reason:
					"This host is too old to archive; update the desktop app on it, or delete the workspace with workspaces_delete",
			};
		}
		if (reason.startsWith("Workspace not found")) {
			return { id, status: "not_found" };
		}
		return { id, status: "failed", reason };
	}
}
