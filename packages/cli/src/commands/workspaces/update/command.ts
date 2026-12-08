import { boolean, CLIError, positional, string } from "@superset/cli-framework";
import { MACHINE_SIZES } from "@superset/shared/billing";
import { workspacesUpdate } from "@superset/tools/operations/workspaces/update";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Update a workspace: a cloud workspace by default if your account has them, else one on this machine; --local or --host picks a host",
	args: [positional("id").required().desc("Workspace UUID")],
	options: {
		host: string().desc(
			"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
		),
		local: boolean().desc("The workspace is on this machine"),
		name: string().desc("Workspace name"),
		taskId: string().desc(
			"Link the workspace to a task by id. On a cloud workspace, also a task slug, added to its linked tasks",
		),
		clearTask: boolean().desc(
			"Unlink the workspace from its task (on a cloud workspace, from every linked task)",
		),
		tag: string()
			.variadic()
			.desc(
				"Replace the workspace's tag set. Repeatable. Each tag files the workspace into a sidebar folder of the same name",
			),
		clearTags: boolean().desc("Remove every tag from the workspace"),
		statusStarted: string().desc(
			"Run status: when the current agent turn started, as an ISO 8601 time or `now`. The desktop sidebar shows the run status under the workspace name",
		),
		statusChecked: string().desc(
			"Run status: when the agent last checked in, as an ISO 8601 time or `now`",
		),
		statusDue: string().desc(
			"Run status: when the agent will next report, as an ISO 8601 time. The sidebar turns amber 5 minutes before it and red once it has passed",
		),
		clearStatus: boolean().desc("Remove the workspace's run status"),
		visibility: string()
			.enum("just_me", "org")
			.desc(
				"Who sees a cloud workspace: `just_me` or `org`. Only its creator can change it",
			),
		addLabel: string()
			.variadic()
			.desc(
				"Add a label to a cloud workspace by name, creating the label when it is new. Repeatable",
			),
		removeLabel: string()
			.variadic()
			.desc("Remove a label from a cloud workspace by name. Repeatable"),
		machineSize: string()
			.enum(...MACHINE_SIZES)
			.desc(
				"Resize a cloud workspace: `small` (2 vCPU, 4 GB), `medium` (4 vCPU, 8 GB), `large` (8 vCPU, 16 GB); `xlarge` and `2xlarge` where your plan includes them. A running box restarts at the new size: every terminal and agent on it ends, files survive",
			),
	},
	run: async ({ ctx, args, options }) => {
		const id = args.id as string;

		if (options.taskId !== undefined && options.clearTask) {
			throw new CLIError(
				"Cannot combine --task-id and --clear-task",
				"Pass one or the other",
			);
		}
		if (options.tag?.length && options.clearTags) {
			throw new CLIError(
				"Cannot combine --tag and --clear-tags",
				"Pass one or the other",
			);
		}

		const statusTimes = {
			statusStartedAt: parseStatusTime(
				"--status-started",
				options.statusStarted,
			),
			statusCheckedAt: parseStatusTime(
				"--status-checked",
				options.statusChecked,
			),
			statusDueAt: parseStatusTime("--status-due", options.statusDue),
		};
		const setsStatus = Object.values(statusTimes).some(
			(value) => value !== undefined,
		);
		if (setsStatus && options.clearStatus) {
			throw new CLIError(
				"Cannot combine --status-* flags and --clear-status",
				"Pass one or the other",
			);
		}
		const runStatus = options.clearStatus
			? { statusStartedAt: null, statusCheckedAt: null, statusDueAt: null }
			: statusTimes;

		const taskId = options.clearTask
			? null
			: options.taskId !== undefined
				? options.taskId
				: undefined;

		// --tag replaces the whole set (the host semantic); --clear-tags is [].
		const tags = options.clearTags
			? []
			: options.tag?.length
				? options.tag
				: undefined;

		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		const hostId = await resolveWorkspaceHost(
			{ host: options.host, local: options.local },
			ctx.api,
			tools.organizationId,
		);
		return runOperation(
			workspacesUpdate,
			{
				hostId,
				id,
				name: options.name ?? undefined,
				taskId,
				tags,
				...runStatus,
				visibility: options.visibility ?? undefined,
				addLabels: options.addLabel ?? undefined,
				removeLabels: options.removeLabel ?? undefined,
				machineSize: options.machineSize ?? undefined,
			},
			tools,
		);
	},
});

function parseStatusTime(
	flag: string,
	value: string | null | undefined,
): string | undefined {
	if (value == null) return undefined;
	if (value === "now") return new Date().toISOString();
	const time = Date.parse(value);
	if (Number.isNaN(time)) {
		throw new CLIError(
			`Invalid ${flag}: ${value}`,
			"Pass an ISO 8601 time, e.g. 2026-01-01T09:00:00Z, or `now`",
		);
	}
	return new Date(time).toISOString();
}
