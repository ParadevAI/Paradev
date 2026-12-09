import { string } from "@superset/cli-framework";
import { environmentsCreate } from "@superset/tools/operations/environments/create";
import { getWebUrl } from "../../../lib/auth";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Create an environment for cloud workspaces to start from",
	options: {
		name: string().required().desc("Environment name"),
		repo: string()
			.variadic()
			.required()
			.desc("Repository as owner/name. Repeatable"),
		primaryRepo: string().desc(
			"Repository a workspace opens on and whose Paradev config runs (default: the first --repo)",
		),
		scope: string()
			.enum("organization", "personal")
			.desc("Who can use it (default: organization)"),
		region: string().desc(
			"Where its workspaces run, e.g. iad1 or fra1 (default: the region nearest you)",
		),
	},
	run: async ({ ctx, options }) => {
		const { data: environment } = await runOperation(
			environmentsCreate,
			{
				name: options.name,
				repos: options.repo as string[],
				primaryRepo: options.primaryRepo ?? undefined,
				scope: options.scope ?? undefined,
				region: options.region ?? undefined,
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		const url = new URL(
			`/environments/${environment.id}`,
			getWebUrl(),
		).toString();
		return {
			data: { ...environment, url },
			message: `Created ${environment.name} (${environment.id}) in ${environment.region}: ${url}`,
		};
	},
});
