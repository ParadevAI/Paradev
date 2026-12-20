import { boolean, number, string, table } from "@superset/cli-framework";
import { workspacesList } from "@superset/tools/operations/workspaces/list";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import type { HostWorkspaceRow } from "../../../lib/host-workspaces";
import { workspaceLinks } from "../../../lib/open-url";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

type CloudWorkspaceRow = { id: string } & Record<string, unknown>;

export default command({
	description:
		"List workspaces, newest first: cloud workspaces by default if your account has them, else this machine's; --local or --host picks a host. On a large account, page with --limit/--offset and keep the JSON small with --fields, e.g. --limit 20 --fields id,name,branch,status,createdAt",
	options: {
		host: string().desc("List workspaces on this host (machineId), or `cloud`"),
		local: boolean().desc("List workspaces on this machine"),
		project: string().desc("Filter by project name (case-insensitive) or id"),
		search: string()
			.alias("s")
			.desc("Search by workspace name or branch substring"),
		tag: string().desc("Filter to workspaces carrying this tag"),
		archived: boolean().desc(
			"List archived workspaces instead; restore one with workspaces unarchive",
		),
		sortBy: string()
			.enum("createdAt", "updatedAt", "name")
			.desc("Sort field (default: createdAt)"),
		sortOrder: string()
			.enum("asc", "desc")
			.desc("Sort direction (default: desc for dates, asc for name)"),
		limit: number().int().min(1).desc("Max results (default: all)"),
		offset: number().int().min(0).desc("Skip this many results"),
	},
	// `display` gets the data alone, and the two listings are different rows;
	// `status` is the cloud-only column, so it tells them apart.
	display: (data) => {
		const rows = data as Record<string, unknown>[];
		if (rows.some((row) => row.status !== undefined)) {
			return table(
				rows,
				["name", "branch", "status", "id"],
				["NAME", "BRANCH", "STATUS", "ID"],
				[30, 30, 14, 36],
			);
		}
		return table(
			rows,
			["name", "branch", "projectName", "tags", "id"],
			["NAME", "BRANCH", "PROJECT", "TAGS", "ID"],
			[30, 30, 24, 20, 36],
		);
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		const hostId = await resolveWorkspaceHost(
			{ host: options.host, local: options.local },
			ctx.api,
			tools.organizationId,
		);
		const { data } = await runOperation(
			workspacesList,
			{
				hostId,
				project: options.project ?? undefined,
				search: options.search || undefined,
				tag: options.tag ?? undefined,
				archived: options.archived ?? undefined,
				sortBy: options.sortBy,
				sortOrder: options.sortOrder,
				limit: options.limit ?? undefined,
				offset: options.offset ?? undefined,
			},
			tools,
		);
		if (!hostId) {
			return (data as CloudWorkspaceRow[]).map((workspace) => ({
				...workspace,
				...workspaceLinks(workspace.id),
			}));
		}
		return (data as HostWorkspaceRow[]).map((workspace) => ({
			...workspace,
			// Orphaned projectIds fall back to the raw id; project-less
			// session workspaces render as "session".
			projectName: workspace.projectName ?? workspace.projectId ?? "session",
			tags: (workspace.tags ?? []).join(", "),
			...workspaceLinks(workspace.id),
		}));
	},
});
