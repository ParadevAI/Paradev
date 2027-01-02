import { type AnyOperation, defineOperation } from "@superset/tools";
import {
	MAX_LINEAR_ISSUES,
	tasksList,
} from "@superset/tools/operations/tasks/list";
import { resolveTracker } from "@superset/tools/operations/tasks/tracker";

export const mcpTasksList: AnyOperation = defineOperation({
	...tasksList,
	async run(input, ctx) {
		const tracker = await resolveTracker(ctx.api, input.tracker);
		if (tracker !== "linear") {
			return tasksList.run({ ...input, tracker: "paradev" }, ctx);
		}
		const reachable = Math.max(1, MAX_LINEAR_ISSUES - input.offset);
		const issues = await tasksList.run(
			{ ...input, tracker, limit: Math.min(input.limit, reachable) },
			ctx,
		);
		if (input.offset + issues.length < MAX_LINEAR_ISSUES) return issues;
		return {
			note: `This tool can list only the first ${MAX_LINEAR_ISSUES} Linear issues. Narrow the search to reach others.`,
			result: issues,
		};
	},
});
