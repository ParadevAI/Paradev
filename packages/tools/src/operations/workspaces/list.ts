import { normalizeWorkspaceTag } from "@superset/shared/workspace-tags";
import { z } from "zod";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { HOST_HINT, requireCloudUnlessHost } from "./require-cloud";

type SortBy = "createdAt" | "updatedAt" | "name";
type Page = {
	sortBy: SortBy;
	sortOrder?: "asc" | "desc";
	limit?: number;
	offset: number;
};

function timeOf(value: unknown): number {
	if (
		typeof value !== "string" &&
		typeof value !== "number" &&
		!(value instanceof Date)
	) {
		return 0;
	}
	const time = new Date(value).getTime();
	return Number.isNaN(time) ? 0 : time;
}

function paginate<
	T extends { name: string; createdAt: unknown; updatedAt: unknown },
>(rows: T[], { sortBy, sortOrder, limit, offset }: Page): T[] {
	const order = sortOrder ?? (sortBy === "name" ? "asc" : "desc");
	const direction = order === "asc" ? 1 : -1;
	const compare =
		sortBy === "name"
			? (a: T, b: T) => a.name.localeCompare(b.name)
			: (a: T, b: T) => timeOf(a[sortBy]) - timeOf(b[sortBy]);
	return [...rows]
		.sort((a, b) => direction * compare(a, b))
		.slice(offset, limit === undefined ? undefined : offset + limit);
}

function selectFields(
	rows: object[],
	fields: string[],
): Record<string, unknown>[] {
	const available = new Set(rows.flatMap((row) => Object.keys(row)));
	const unknown = fields.find((field) => !available.has(field));
	if (rows.length > 0 && unknown !== undefined) {
		throw new ToolError(
			`Unknown field: ${unknown}`,
			`Available fields: ${[...available].join(", ")}`,
		);
	}
	return rows.map((row) =>
		Object.fromEntries(
			fields
				.filter((field) => field in row)
				.map((field) => [field, (row as Record<string, unknown>)[field]]),
		),
	);
}

const listInput = z.object({
	hostId: z
		.string()
		.min(1)
		.optional()
		.describe(
			"Host machineId to query (see `hosts_list`). Omit to list cloud workspaces (accounts with cloud workspaces only).",
		),
	project: z
		.string()
		.min(1)
		.optional()
		.describe(
			"Host only: keep workspaces of this project, by name (case-insensitive) or id.",
		),
	search: z
		.string()
		.min(1)
		.optional()
		.describe("Keep workspaces whose name or branch contains this text."),
	tag: z
		.string()
		.optional()
		.describe("Host only: keep workspaces carrying this tag."),
	archived: z
		.boolean()
		.optional()
		.describe(
			"List archived workspaces instead of live ones. On a host, a workspace is deleted after the host's retention setting (1 day by default) and its branch is kept; a session with unsaved work stays archived.",
		),
	sortBy: z
		.enum(["createdAt", "updatedAt", "name"])
		.default("createdAt")
		.describe("Sort key. Default createdAt."),
	sortOrder: z
		.enum(["asc", "desc"])
		.optional()
		.describe("Default desc (newest first) for dates, asc for name."),
	limit: z
		.number()
		.int()
		.min(1)
		.optional()
		.describe("Return at most this many rows, after sorting. Default all."),
	offset: z
		.number()
		.int()
		.min(0)
		.default(0)
		.describe("Skip this many rows, after sorting."),
	fields: z
		.array(z.string().min(1))
		.min(1)
		.optional()
		.describe(
			"Keep only these keys in each row, e.g. ['id','name','branch','status']. Default all keys.",
		),
});

export const workspacesList = defineOperation({
	name: "workspaces_list",
	cli: ["workspaces", "list"],
	title: "List workspaces",
	description:
		"List workspaces. Without hostId, the organization's cloud workspaces with their status ('provisioning', 'awake', 'asleep', 'failed'; an asleep one wakes when used) — use it to watch one created by workspaces_create reach 'awake'. With hostId, the workspaces on that host (see hosts_list), including the host-served projectName and tags; use this to find a workspace ID for automations_create's v2WorkspaceId. `search` matches name or branch; `project` and `tag` filter a host's workspaces only. `archived` lists archived workspaces instead, which workspaces_unarchive restores. Rows are newest first; `sortBy`, `limit` and `offset` page through them. Each cloud row carries its full launch prompt, so on a large account pass `fields` (e.g. ['id','name','branch','status']) and a `limit`.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: listInput,
	async run(input, ctx) {
		const rows = await listRows(input, ctx);
		return input.fields ? selectFields(rows, input.fields) : rows;
	},
});

async function listRows(input: z.output<typeof listInput>, ctx: ToolContext) {
	const search = input.search?.toLowerCase();
	const matches = (workspace: { name: string; branch: string }) =>
		!search ||
		workspace.name.toLowerCase().includes(search) ||
		workspace.branch.toLowerCase().includes(search);

	if (!input.hostId) {
		for (const field of ["project", "tag"] as const) {
			if (input[field] !== undefined) {
				throw new ToolError(
					`${field} does not apply to cloud workspaces`,
					HOST_HINT,
				);
			}
		}
		await requireCloudUnlessHost(ctx, input.hostId);
		const workspaces = await ctx.api.cloudWorkspace.list.query({
			organizationId: ctx.organizationId,
			archived: input.archived ?? false,
		});
		return paginate(workspaces.filter(matches), input);
	}

	// Both sides normalized: `Perf` matches a workspace tagged "perf".
	const tag = normalizeWorkspaceTag(input.tag);
	if (input.tag !== undefined && tag == null) {
		throw new ToolError(
			"Invalid tag",
			"Tags are 1-64 characters after trimming",
		);
	}
	const project = input.project?.toLowerCase();
	const host = await ctx.host(input.hostId);
	const workspaces = input.archived
		? (
				await host.workspace.list.query({
					includeArchived: false,
					includeUserArchived: true,
				})
			).filter((workspace) => workspace.archiveReason === "user")
		: await host.workspace.list.query();
	const kept = workspaces
		.filter(
			(workspace) =>
				!project ||
				workspace.projectId?.toLowerCase() === project ||
				workspace.projectName?.toLowerCase() === project,
		)
		.filter(matches)
		.filter((workspace) => tag == null || (workspace.tags ?? []).includes(tag));
	return paginate(kept, input);
}
