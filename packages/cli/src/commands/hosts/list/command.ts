import { string, table } from "@superset/cli-framework";
import { getHostId } from "@superset/shared/host-info";
import { hostsList } from "@superset/tools/operations/hosts/list";
import { command } from "../../../lib/command";
import { resolveOrganizationFromContext } from "../../../lib/resolve-org";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "List hosts accessible to you in an organization",
	options: {
		org: string().desc("Organization (id, slug, or name); defaults to active"),
	},
	display: (data) =>
		table(
			data as Record<string, unknown>[],
			["name", "online", "id"],
			["NAME", "ONLINE", "ID"],
		),
	run: async ({ ctx, options }) => {
		const { id: organizationId } = await resolveOrganizationFromContext(
			ctx.api,
			ctx.config.organizationId,
			options.org,
		);

		const { data: rows } = await runOperation(
			hostsList,
			{ organizationId },
			createCliToolContext(
				{ ...ctx, config: { ...ctx.config, organizationId } },
				{ host: undefined, local: undefined },
			),
		);
		const localHostId = getHostId();
		return rows.map((row) => ({
			id: row.id,
			name: row.name,
			online: row.online ? "yes" : row.id === localHostId ? "local" : "no",
		}));
	},
});
