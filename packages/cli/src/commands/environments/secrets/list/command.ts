import { string, table } from "@superset/cli-framework";
import { environmentsSecretsList } from "@superset/tools/operations/environments/secrets/list";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

export default command({
	description: "List an environment's variables; values are never shown",
	options: {
		environment: string().desc(
			"Environment ID (see: paradev environments list); required when the organization has several",
		),
	},
	display: (data) =>
		table(
			((data as { secrets: Record<string, unknown>[] }).secrets ?? []).map(
				(row) => ({
					...row,
					note: row.ignoredReason ? "not passed to workspaces" : "",
				}),
			),
			["key", "visibility", "updatedAt", "note"],
			["NAME", "VISIBILITY", "UPDATED", "NOTE"],
			[48, 10, 24, 26],
		),
	run: async ({ ctx, options }) =>
		runOperation(
			environmentsSecretsList,
			{ environmentId: options.environment ?? undefined },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
