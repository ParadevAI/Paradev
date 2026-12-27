import {
	sanitizeBranchNameWithMaxLength,
	slugifyForBranch,
} from "@superset/shared/workspace-launch";

/** e.g. "email-triage-2026-04-19-17-30-00-1b9d6bcd" */
export function runBranchName(
	automationName: string,
	runId: string,
	now: Date,
): string {
	const timestamp = now.toISOString().slice(0, 19).replace(/[T:]/g, "-");
	const slug = slugifyForBranch(automationName, 30) || "automation";
	const readable = sanitizeBranchNameWithMaxLength(`${slug}-${timestamp}`, 60);
	// Added after sanitizing, which cuts a segment at 50 characters.
	return `${readable}-${runId.slice(0, 8)}`;
}
