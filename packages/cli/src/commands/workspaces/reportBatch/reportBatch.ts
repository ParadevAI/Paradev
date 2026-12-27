import { CLIError } from "@superset/cli-framework";
import type { ArchiveReport } from "@superset/tools/operations/workspaces/delete";

/** Any id left unchanged fails the command, with the whole report as its data. */
export function reportBatch(
	report: ArchiveReport,
	hostId: string | undefined,
	verb: "Archived" | "Deleted",
): { data: ArchiveReport; message: string } {
	return hostId ? reportOnHost(report, hostId, verb) : reportInCloud(report);
}

function reportInCloud(report: ArchiveReport) {
	const { deleted, notFound, failed } = report;
	if (notFound.length > 0 || failed.length > 0) {
		const lines = [
			...(notFound.length > 0
				? [`No cloud workspace in this organization: ${notFound.join(", ")}`]
				: []),
			...failed.map(({ id, reason }) => `Failed: ${id}: ${reason}`),
		];
		const alsoArchived =
			deleted.length > 0 ? ` (archived: ${deleted.join(", ")})` : "";
		throw new CLIError(
			`${lines.join("\n")}${alsoArchived}`,
			notFound.length > 0
				? "Pass --local or --host <id> if it lives on a machine"
				: undefined,
			report,
		);
	}
	return {
		data: report,
		message:
			deleted.length === 1
				? `Archived cloud workspace ${deleted[0]}`
				: `Archived ${deleted.length} cloud workspaces`,
	};
}

function reportOnHost(
	report: ArchiveReport,
	hostId: string,
	verb: "Archived" | "Deleted",
) {
	const lines = [
		...report.deleted.map(
			(id) => `${verb} workspace ${id}${branchNote(report, id)}`,
		),
		...report.warnings.map((warning) => `Warning: ${warning}`),
		...report.notFound.map(
			(id) => `Not found: no workspace ${id} on host ${hostId}`,
		),
		...report.failed.map(({ id, reason }) => `Failed: ${id}: ${reason}`),
	];
	if (report.notFound.length > 0 || report.failed.length > 0) {
		throw new CLIError(
			lines.join("\n"),
			report.notFound.length > 0
				? "Pass full workspace IDs (paradev workspaces list), and --host <id> for a workspace on another machine"
				: undefined,
			report,
		);
	}
	return {
		data: report,
		message:
			report.deleted.length === 1 && report.warnings.length === 0
				? `${verb} workspace ${report.deleted[0]}${branchNote(report, report.deleted[0])}`
				: lines.join("\n"),
	};
}

function branchNote(report: ArchiveReport, id: string | undefined): string {
	if (!report.branchesDeleted || id === undefined) return "";
	return report.branchesDeleted.includes(id)
		? " (branch deleted)"
		: " (branch not deleted)";
}
