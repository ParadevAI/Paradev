import { rawErrorMessage } from "@superset/i18n/errors";
import { z } from "zod";
import type { HostClient, ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { deleteOnHost, type HostBatchOutcome } from "./delete-on-host";
import { requireCloudUnlessHost } from "./require-cloud";

export interface ArchiveReport {
	deleted: string[];
	branchesDeleted?: string[];
	notFound: string[];
	failed: { id: string; reason: string }[];
	warnings: string[];
}

export function isArchiveReport(value: unknown): value is ArchiveReport {
	return (
		typeof value === "object" &&
		value !== null &&
		Array.isArray((value as ArchiveReport).deleted) &&
		Array.isArray((value as ArchiveReport).failed)
	);
}

export const workspaceBatchInput = z.object({
	hostId: hostIdInput,
	ids: z.array(z.string().min(1)).optional().describe("Workspace UUIDs."),
	id: z
		.string()
		.min(1)
		.optional()
		.describe("A single workspace UUID; the same as `ids` with one entry."),
});

export const workspacesDelete = defineOperation({
	name: "workspaces_delete",
	cli: ["workspaces", "delete"],
	title: "Delete workspace",
	description:
		"Delete workspaces by UUID; each id is reported in `deleted`, `notFound` or `failed`, and one failure does not stop the rest. The call fails when no workspace was deleted. Without hostId they are cloud workspaces, archived the same as workspaces_archive. With hostId the delete is permanent, so prefer workspaces_archive unless the user asks to delete: the host runs the project's teardown script (the teardown commands in .paradev/config.toml or config.json, or .paradev/teardown.sh; repos not yet moved use .superset/, if configured), then removes the git worktree folder with any uncommitted changes; the branch stays unless deleteBranch is true. A teardown failure does not block the delete and is reported in `warnings`, and 'main'-type workspaces cannot be deleted.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
	},
	input: workspaceBatchInput.extend({
		deleteBranch: z
			.boolean()
			.optional()
			.describe(
				"Also delete each workspace's local branch with git branch -D, so unpushed commits are lost. Host workspaces only; ids whose branch was deleted are listed in `branchesDeleted`.",
			),
	}),
	run: async (input, ctx) => {
		if (input.deleteBranch && !input.hostId) {
			throw new ToolError(
				"deleteBranch only applies to workspaces on a host",
				"Pass hostId if the workspaces live on a machine",
			);
		}
		return runWorkspaceBatch(input, ctx, (host, ids) =>
			deleteOnHost(host, ids, input.deleteBranch),
		);
	},
});

type HostBatch = (
	host: HostClient,
	ids: string[],
) => Promise<HostBatchOutcome[]>;

/** Cloud workspaces are archived either way: they have no permanent delete. */
export async function runWorkspaceBatch(
	input: z.infer<typeof workspaceBatchInput>,
	ctx: ToolContext,
	onHost: HostBatch,
): Promise<ArchiveReport> {
	const ids = [...(input.ids ?? []), ...(input.id ? [input.id] : [])];
	if (ids.length === 0) {
		throw new ToolError("No workspace given", "Pass ids or id");
	}
	const report: ArchiveReport = {
		deleted: [],
		notFound: [],
		failed: [],
		warnings: [],
	};

	if (!input.hostId) {
		await requireCloudUnlessHost(ctx, input.hostId);
		for (const id of ids) {
			try {
				const result = await ctx.api.cloudWorkspace.delete.mutate({ id });
				(result.deleted ? report.deleted : report.notFound).push(id);
			} catch (error) {
				report.failed.push({ id, reason: rawErrorMessage(error) });
			}
		}
		return requireOneArchived(report);
	}

	const host = await ctx.host(input.hostId);
	for (const outcome of await onHost(host, ids)) {
		if (outcome.status === "deleted") {
			report.deleted.push(outcome.id);
			if (outcome.branchDeleted !== undefined) {
				report.branchesDeleted ??= [];
				if (outcome.branchDeleted) report.branchesDeleted.push(outcome.id);
			}
			for (const warning of outcome.warnings) {
				report.warnings.push(`${outcome.id}: ${warning}`);
			}
		} else if (outcome.status === "not_found") {
			report.notFound.push(outcome.id);
		} else {
			report.failed.push({ id: outcome.id, reason: outcome.reason });
		}
	}
	return requireOneArchived(report);
}

function requireOneArchived(report: ArchiveReport): ArchiveReport {
	if (report.deleted.length > 0) return report;
	const reasons = [
		...report.notFound.map((id) => `${id}: not found`),
		...report.failed.map(({ id, reason }) => `${id}: ${reason}`),
	];
	throw new ToolError(
		`No workspace was changed (${reasons.join("; ")})`,
		report.notFound.length > 0
			? "Check the ids with workspaces_list, and pass hostId for a workspace on a host"
			: undefined,
		report,
	);
}
