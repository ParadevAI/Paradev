import { MACHINE_SIZES } from "@superset/shared/billing";
import { workspaceTagsInputSchema } from "@superset/shared/workspace-tags";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { hostIdInput } from "../shared-inputs";
import { requireCloudUnlessHost } from "./require-cloud";
import {
	type CloudWorkspaceResize,
	describeResize,
	updateCloudWorkspace,
} from "./update-cloud-workspace";

const runStatusTime = (description: string) =>
	z
		.string()
		.datetime({ offset: true })
		.nullable()
		.optional()
		.describe(`${description} ISO 8601 time; null clears it.`);

const RUN_STATUS_FIELDS = [
	"statusStartedAt",
	"statusCheckedAt",
	"statusDueAt",
] as const;

export const workspacesUpdate = defineOperation({
	name: "workspaces_update",
	cli: ["workspaces", "update"],
	title: "Update workspace",
	description:
		"Update a workspace. Without hostId it is a cloud workspace: rename it, replace its tags, link a task (by id or slug; added to its linked tasks) or unlink every task, set its visibility, add or remove labels by name, or resize its machine. With hostId (see hosts_list / workspaces_list), rename, retag, link or unlink a task, or set the run status on a workspace on that host. `taskId: null` unlinks. Tags are a full replacement of the tag set; `tags: []` clears them. The run status is three optional times an agent reports for a long turn (statusStartedAt, statusCheckedAt, statusDueAt); the desktop sidebar shows them under the workspace name. Each field sets only itself, and null clears it.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		idempotentHint: true,
		openWorldHint: false,
	},
	input: z.object({
		hostId: hostIdInput,
		id: z.string().min(1).describe("Workspace UUID."),
		name: z.string().min(1).optional().describe("New workspace name."),
		taskId: z
			.string()
			.min(1)
			.nullable()
			.optional()
			.describe(
				"Link the workspace to a task by id (a cloud workspace also takes a task slug, added to its linked tasks); null unlinks it (on a cloud workspace, from every linked task).",
			),
		tags: workspaceTagsInputSchema
			.optional()
			.describe(
				"Full replacement of the workspace's tag set. Tags are plain strings, normalized to trimmed lowercase; each tag surfaces as a sidebar folder.",
			),
		visibility: z
			.enum(["just_me", "org"])
			.optional()
			.describe(
				"Cloud only: who sees the workspace, `just_me` or `org`. Only its creator can change it.",
			),
		addLabels: z
			.array(z.string().min(1))
			.optional()
			.describe(
				"Cloud only: labels to add by name; a new name creates the label.",
			),
		removeLabels: z
			.array(z.string().min(1))
			.optional()
			.describe("Cloud only: labels to remove by name."),
		statusStartedAt: runStatusTime(
			"Host only: when the current agent turn started.",
		),
		statusCheckedAt: runStatusTime(
			"Host only: when the agent last checked in.",
		),
		statusDueAt: runStatusTime(
			"Host only: when the agent will next report. The sidebar turns amber 5 minutes before it and red once it has passed.",
		),
		machineSize: z
			.enum(MACHINE_SIZES)
			.optional()
			.describe(
				"Cloud only: resize the machine — `small` (2 vCPU, 4 GB), `medium` (4 vCPU, 8 GB), `large` (8 vCPU, 16 GB); `xlarge` and `2xlarge` where the plan includes them. A running box restarts at the new size: every terminal and agent on it ends, files survive.",
			),
	}),
	async run(input, ctx) {
		const cloudOnly = {
			visibility: input.visibility,
			addLabels: input.addLabels?.length ? input.addLabels : undefined,
			removeLabels: input.removeLabels?.length ? input.removeLabels : undefined,
			machineSize: input.machineSize,
		};
		const runStatus = Object.fromEntries(
			RUN_STATUS_FIELDS.flatMap((field) => {
				const value = input[field];
				if (value === undefined) return [];
				return [[field, value === null ? null : Date.parse(value)]];
			}),
		) as Partial<Record<(typeof RUN_STATUS_FIELDS)[number], number | null>>;
		const setsRunStatus = Object.keys(runStatus).length > 0;
		if (
			input.name === undefined &&
			input.taskId === undefined &&
			input.tags === undefined &&
			!setsRunStatus &&
			Object.values(cloudOnly).every((value) => value === undefined)
		) {
			throw new ToolError(
				"No fields to update",
				"Pass name, taskId, tags, statusStartedAt, statusCheckedAt, statusDueAt, visibility, addLabels, removeLabels or machineSize",
			);
		}

		if (!input.hostId) {
			if (setsRunStatus) {
				throw new ToolError(
					"The run status applies to workspaces on a host only",
					"Pass the host (hostId, --local, --host) the workspace lives on",
				);
			}
			await requireCloudUnlessHost(ctx, input.hostId);
			return updateCloudWorkspace(ctx.api, input.id, {
				name: input.name,
				tags: input.tags,
				task: input.taskId,
				...cloudOnly,
			});
		}
		for (const [field, value] of Object.entries(cloudOnly)) {
			if (value !== undefined) {
				throw new ToolError(
					`${field} applies to cloud workspaces only`,
					"Omit the host (hostId, --local, --host) to target a cloud workspace",
				);
			}
		}
		const host = await ctx.host(input.hostId);
		const updated = await host.workspace.update.mutate({
			id: input.id,
			...(input.name !== undefined ? { name: input.name } : {}),
			...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
			...(input.tags !== undefined ? { tags: input.tags } : {}),
			...runStatus,
		});
		// An older host drops fields it does not know and still succeeds.
		if (setsRunStatus && !("statusDueAt" in updated)) {
			throw new ToolError(
				"This host is too old to store a run status",
				"Update Paradev on that host",
			);
		}
		return updated;
	},
	summary(output, input) {
		const resize = (output as { resize?: CloudWorkspaceResize }).resize;
		if (resize) return describeResize(input.id, resize);
		return input.hostId
			? `Updated workspace ${input.id}`
			: `Updated cloud workspace ${input.id}`;
	},
});
