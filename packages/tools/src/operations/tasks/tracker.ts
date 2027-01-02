import type { RouterOutputs } from "@superset/trpc";
import { LinearLookupError } from "@superset/trpc/linear-lookup";
import { z } from "zod";
import type { ApiClient } from "../../context";
import { ToolError } from "../../errors";

export type TaskTracker = "superset" | "linear";

/** Saved prompts and scripts still pass the old name, `superset`. */
export const trackerInput = z
	.preprocess(
		(tracker) => (tracker === "superset" ? "paradev" : tracker),
		z.enum(["paradev", "linear"]),
	)
	.nullish()
	.describe(
		"Work on Paradev tasks or Linear issues. Omit to use the organization's task tracker setting. A call reaches one tracker only.",
	);

export const taskPriorityValues = [
	"urgent",
	"high",
	"medium",
	"low",
	"none",
] as const;

export const dueDateInput = z.union([
	z.iso.date(),
	z.iso.datetime({ offset: true }),
]);

export type SupersetTask = NonNullable<RouterOutputs["task"]["byIdOrSlug"]>;
export type LinearWorkspace =
	RouterOutputs["integration"]["linear"]["workspace"];
export type LinearIssue =
	RouterOutputs["integration"]["linear"]["issues"]["issues"][number];
export type LinearIssueDetail = RouterOutputs["integration"]["linear"]["issue"];

export async function resolveTracker(
	api: ApiClient,
	requested: string | null | undefined,
): Promise<TaskTracker> {
	if (requested) return requested === "linear" ? "linear" : "superset";
	const organization = await api.organization.getActive.query();
	return organization?.taskTracker ?? "superset";
}

export type ResolvedTask =
	| { tracker: "superset"; task: SupersetTask }
	| { tracker: "linear"; issueId: string };

export async function resolveTask(
	api: ApiClient,
	idOrSlug: string,
	requested: string | null | undefined,
): Promise<ResolvedTask> {
	if ((await resolveTracker(api, requested)) === "linear") {
		return { tracker: "linear", issueId: idOrSlug };
	}
	const task = await api.task.byIdOrSlug.query(idOrSlug);
	if (!task) throw new ToolError(`Task not found: ${idOrSlug}`);
	return { tracker: "superset", task };
}

export function rejectUnsupported(fields: Record<string, unknown>) {
	const passed = Object.entries(fields)
		.filter(([, value]) => value != null && value !== false)
		.map(([name]) => name);
	if (passed.length > 0) {
		throw new ToolError(
			`Not supported for Linear issues: ${passed.join(", ")}`,
			'Pass tracker "paradev" to work on Paradev tasks',
		);
	}
}

export function withLookupHint<T>(lookup: () => T): T {
	try {
		return lookup();
	} catch (error) {
		if (error instanceof LinearLookupError) {
			throw new ToolError(error.message, error.hint);
		}
		throw error;
	}
}
