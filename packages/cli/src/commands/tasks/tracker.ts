import { string } from "@superset/cli-framework";
import {
	resolveTracker,
	type TaskTracker,
} from "@superset/tools/operations/tasks/tracker";
import type { CliToolContext } from "../../lib/tool-context";

export const trackerOption = string()
	.enum("superset", "linear")
	.desc(
		"Work on Paradev tasks or Linear issues (default: the organization's setting)",
	);

/** Resolved once up front, so the command knows which shape the operation returns. */
export function resolveCliTracker(
	tools: CliToolContext,
	requested: string | undefined,
): Promise<TaskTracker> {
	return resolveTracker(
		tools.api,
		requested === "superset" || requested === "linear" ? requested : undefined,
	);
}

export function splitLabels(labels: string | undefined): string[] | undefined {
	return labels
		?.split(",")
		.map((label) => label.trim())
		.filter(Boolean);
}
