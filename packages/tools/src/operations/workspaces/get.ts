import { TRPCClientError } from "@trpc/client";
import { z } from "zod";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { HOST_HINT, requireCloudUnlessHost } from "./require-cloud";

export const workspacesGet = defineOperation({
	name: "workspaces_get",
	cli: ["workspaces", "get"],
	title: "Get workspace",
	description:
		"Details of one workspace by id. Without hostId, a cloud workspace's record (status, visibility, agentStatus, description, environment, repositories, linked tasks, labels); reading it never wakes its sandbox. With hostId, the workspace on that host: branch, type, project, host name, linked task, worktree path, whether the worktree still exists, and the run status an agent reported (statusStartedAt, statusCheckedAt, statusDueAt; null when not set).",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		id: z.string().min(1).describe("Workspace UUID."),
	}),
	async run(input, ctx) {
		if (input.hostId) return hostDetail(ctx, input.hostId, input.id);
		await requireCloudUnlessHost(ctx, input.hostId);
		return cloudDetail(ctx, input.id);
	},
});

async function cloudDetail(ctx: ToolContext, id: string) {
	const row = await ctx.api.cloudWorkspace.get.query({ id }).catch((error) => {
		if (
			error instanceof TRPCClientError &&
			(error.data?.code === "NOT_FOUND" || error.data?.code === "BAD_REQUEST")
		) {
			throw new ToolError(
				`No cloud workspace ${id} in this organization`,
				HOST_HINT,
			);
		}
		throw error;
	});
	const joined = (values: string[]) => values.join(", ") || null;
	return {
		id: row.id,
		name: row.name,
		branch: row.branch,
		status: row.status,
		visibility: row.visibility,
		agentStatus: row.agentStatus,
		description: row.description,
		environmentId: row.environment?.id ?? null,
		createdByUserId: row.createdBy?.userId ?? null,
		createdAt: row.createdAt,
		archivedAt: row.deletedAt,
		repositories: joined(row.repositories.map((repo) => repo.fullName)),
		tasks: joined(row.tasks.map((task) => task.slug)),
		labels: joined(row.labels.map((label) => label.name)),
	};
}

/** The host id is enriched with its cloud name for display only. */
async function hostDetail(ctx: ToolContext, hostId: string, id: string) {
	const [workspaces, hosts] = await Promise.all([
		ctx.host(hostId).then((host) => host.workspace.list.query()),
		ctx.api.host.list
			.query({ organizationId: ctx.organizationId })
			.catch(() => [] as Array<{ id: string; name: string }>),
	]);
	const workspace = workspaces.find((row) => row.id === id);
	if (!workspace) {
		throw new ToolError(
			`Workspace not found on host ${hostId}: ${id}`,
			HOST_HINT,
		);
	}
	return {
		id: workspace.id,
		name: workspace.name,
		branch: workspace.branch,
		type: workspace.type,
		projectId: workspace.projectId,
		projectName: workspace.projectName ?? workspace.projectId,
		hostId: workspace.hostId,
		hostName:
			hosts.find((host) => host.id === workspace.hostId)?.name ??
			workspace.hostId,
		taskId: workspace.taskId,
		worktreePath: workspace.worktreePath,
		worktreeExists: workspace.worktreeExists,
		createdAt: workspace.createdAt,
		statusStartedAt: toDate(workspace.statusStartedAt),
		statusCheckedAt: toDate(workspace.statusCheckedAt),
		statusDueAt: toDate(workspace.statusDueAt),
	};
}

/** A host that predates the run status omits its fields. */
function toDate(epochMs: number | null | undefined): Date | null {
	return epochMs == null ? null : new Date(epochMs);
}
