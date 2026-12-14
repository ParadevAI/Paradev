import { rawErrorMessage } from "@superset/i18n/errors";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { archiveOnHost } from "./archive-on-host";
import { requireCloudUnlessHost } from "./require-cloud";

export interface ArchiveReport {
	deleted: string[];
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

export const workspacesDelete = defineOperation({
	name: "workspaces_delete",
	cli: ["workspaces", "archive"],
	title: "Delete workspace",
	description:
		"Archive (delete) workspaces by UUID; each id is reported in `deleted`, `notFound` or `failed`, and one failure does not stop the rest. The call fails when no workspace was archived. Without hostId they are cloud workspaces: the sandbox stops within a minute, which is what stops it billing (nothing else does, including leaving it idle), and is deleted with everything inside after 7 days, so push or save work first; workspaces_unarchive before then restores it with its disk. With hostId, the host runs the project's teardown script (the teardown commands in .paradev/config.toml or config.json, or .paradev/teardown.sh; repos not yet moved use .superset/, if configured), then removes the git worktree folder with any uncommitted changes; the branch stays. A teardown failure does not block the delete and is reported in `warnings`, and 'main'-type workspaces cannot be deleted.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
	},
	input: z.object({
		hostId: hostIdInput,
		ids: z
			.array(z.string().min(1))
			.optional()
			.describe("Workspace UUIDs to archive."),
		id: z
			.string()
			.min(1)
			.optional()
			.describe("A single workspace UUID; the same as `ids` with one entry."),
	}),
	async run(input, ctx): Promise<ArchiveReport> {
		const ids = [...(input.ids ?? []), ...(input.id ? [input.id] : [])];
		if (ids.length === 0) {
			throw new ToolError("No workspace to archive", "Pass ids or id");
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
		for (const outcome of await archiveOnHost(host, ids)) {
			if (outcome.status === "deleted") {
				report.deleted.push(outcome.id);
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
	},
});

function requireOneArchived(report: ArchiveReport): ArchiveReport {
	if (report.deleted.length > 0) return report;
	const reasons = [
		...report.notFound.map((id) => `${id}: not found`),
		...report.failed.map(({ id, reason }) => `${id}: ${reason}`),
	];
	throw new ToolError(
		`No workspace was archived (${reasons.join("; ")})`,
		report.notFound.length > 0
			? "Check the ids with workspaces_list, and pass hostId for a workspace on a host"
			: undefined,
		report,
	);
}
