import { boolean, CLIError, positional, string } from "@superset/cli-framework";
import { readPublicEnv } from "@superset/shared/public-env";
import { workspacesGet } from "@superset/tools/operations/workspaces/get";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import { workspaceLinks } from "../../../lib/open-url";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Show details for a single workspace by id",
	args: [
		positional("id").desc("Workspace ID (defaults to $SUPERSET_WORKSPACE_ID)"),
	],
	options: {
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		field: string()
			.alias("f")
			.desc(
				"Print a single field's raw value (e.g. name, branch, worktreePath)",
			),
	},
	run: async ({ ctx, args, options }) => {
		const id = (args.id as string | undefined) ?? readPublicEnv("WORKSPACE_ID");
		if (!id) {
			throw new CLIError(
				"No workspace id",
				"Pass an id or run inside a workspace where $SUPERSET_WORKSPACE_ID is set",
			);
		}

		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		const hostId = await resolveWorkspaceHost(
			{ host: options.host, local: options.local },
			ctx.api,
			tools.organizationId,
		);
		const { data } = await runOperation(workspacesGet, { hostId, id }, tools);
		const detail = { ...data, ...workspaceLinks(data.id) };

		if (options.field) {
			if (!Object.hasOwn(detail, options.field)) {
				throw new CLIError(
					`Unknown field: ${options.field}`,
					`Available fields: ${Object.keys(detail).join(", ")}`,
				);
			}
			const value = (detail as Record<string, unknown>)[options.field];
			return {
				data: detail,
				message: value === null || value === undefined ? "" : String(value),
			};
		}

		const width = Math.max(...Object.keys(detail).map((key) => key.length));
		const message = Object.entries(detail)
			.map(([key, value]) => {
				const shown = value === null || value === undefined ? "—" : value;
				return `${key.padEnd(width)}  ${shown}`;
			})
			.join("\n");

		return { data: detail, message };
	},
});
