import { rawErrorMessage } from "@superset/i18n/errors";
import { TRPCClientError } from "@trpc/client";
import type { HostClient } from "../../context";

export type HostBatchOutcome =
	| {
			id: string;
			status: "deleted";
			warnings: string[];
			branchDeleted?: boolean;
	  }
	| { id: string; status: "not_found" }
	| { id: string; status: "failed"; reason: string };

type WorkspaceClient = {
	workspace: {
		delete: Pick<HostClient["workspace"]["delete"], "mutate">;
		get: Pick<HostClient["workspace"]["get"], "query">;
	};
};

export async function deleteOnHost(
	client: WorkspaceClient,
	ids: string[],
	deleteBranch = false,
): Promise<HostBatchOutcome[]> {
	const outcomes: HostBatchOutcome[] = [];
	for (const id of deleteBranch ? new Set(ids) : ids) {
		outcomes.push(await deleteOne(client, id, deleteBranch));
	}
	return outcomes;
}

async function deleteOne(
	client: WorkspaceClient,
	id: string,
	deleteBranch: boolean,
): Promise<HostBatchOutcome> {
	let result: Awaited<ReturnType<typeof client.workspace.delete.mutate>>;
	try {
		result = await client.workspace.delete.mutate(
			deleteBranch ? { id, deleteBranch } : { id },
		);
	} catch (error) {
		return { id, status: "failed", reason: rawErrorMessage(error) };
	}
	const deleted: HostBatchOutcome = {
		id,
		status: "deleted",
		warnings: result.warnings ?? [],
		// A host older than the flag drops it and reports no branch deleted.
		...(deleteBranch ? { branchDeleted: result.branchDeleted === true } : {}),
	};
	if ("found" in result && typeof result.found === "boolean") {
		return result.found ? deleted : { id, status: "not_found" };
	}
	// Hosts before `found` answer success for any id. A delete only archives
	// the row, so a row that is still missing afterwards never existed.
	try {
		await client.workspace.get.query({ id });
		return deleted;
	} catch (error) {
		if (error instanceof TRPCClientError && error.data?.code === "NOT_FOUND") {
			return { id, status: "not_found" };
		}
		return { id, status: "failed", reason: rawErrorMessage(error) };
	}
}
