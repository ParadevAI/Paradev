import { number, string, table } from "@superset/cli-framework";
import { organizationMembersList } from "@superset/tools/operations/organization/members-list";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

export default command({
	description: "List members of the active organization",
	options: {
		search: string().alias("s").desc("Search by name or email"),
		limit: number().default(50).desc("Max results"),
	},
	display: (data) =>
		table(
			data as Record<string, unknown>[],
			["name", "email", "role", "id"],
			["NAME", "EMAIL", "ROLE", "ID"],
		),
	run: async ({ ctx, options }) => {
		const { data } = await runOperation(
			organizationMembersList,
			{ search: options.search ?? undefined, limit: options.limit },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return data.members;
	},
});
