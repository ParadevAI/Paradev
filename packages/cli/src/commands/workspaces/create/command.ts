import { boolean, CLIError, number, string } from "@superset/cli-framework";
import { MACHINE_SIZES } from "@superset/shared/billing";
import {
	type HostCreateResult,
	workspacesCreate,
} from "@superset/tools/operations/workspaces/create";
import { resolveWorkspaceHost } from "../../../lib/cloud-workspaces";
import { command } from "../../../lib/command";
import {
	type ResolvedHostTarget,
	resolveHostTarget,
} from "../../../lib/host-target";
import { workspaceLinks } from "../../../lib/open-url";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { uploadAttachments } from "../../../lib/upload-attachments";
import { createCloudWorkspace } from "./createCloudWorkspace";
import { currentWorkspaceProjectId } from "./currentWorkspaceProjectId";

export default command({
	description:
		"Create a workspace in the cloud if available, otherwise on this machine. Use --local or --host to pick a host. Use a shared --tag to group related workspaces in a sidebar folder within each project",
	options: {
		host: string().desc("Create on this host (machineId), or `cloud`"),
		local: boolean().desc("Create on this machine"),
		environment: string().desc(
			"Environment ID a cloud workspace starts from (see: paradev environments list); required when several have repositories",
		),
		machineSize: string()
			.enum(...MACHINE_SIZES)
			.desc(
				"Machine size of a cloud workspace: `small` (2 vCPU, 4 GB), `medium` (4 vCPU, 8 GB) or `large` (8 vCPU, 16 GB); `xlarge` and `2xlarge` where your plan includes them. Omitted: the environment's size, else your organization's default",
			),
		project: string().desc(
			"Project ID, for a workspace on a host. Inside a project workspace on the same host, defaults to that workspace's project; otherwise required with --local or --host unless --session",
		),
		session: boolean().desc(
			"Create a project-less session (a managed scratch folder) on a host, outside every project. Only when that is asked for; cannot be combined with --project",
		),
		name: string().desc("Workspace name"),
		checkout: string().desc(
			"Where the files live: `worktree` (default) checks out --branch in its own worktree; `local` uses the project's checkout as it is — no branch switch, files shared with the project's other local workspaces",
		),
		branch: string().desc(
			"Git branch the workspace works on, for a workspace on a host (required there unless --pr, --task, or --checkout local is set). A cloud workspace always gets a new branch of its own; use --base-branch",
		),
		pr: number().desc("PR number — checks out the verified PR head"),
		task: string().desc(
			"Task ID to link. When --branch is omitted, the task's provider branch name (e.g. Linear's) is used verbatim",
		),
		baseBranch: string().desc(
			"Branch to start from. On a host: used when --branch does not exist (defaults to the project default). In the cloud: the branch the workspace's new branch is cut from (defaults to the repository default)",
		),
		skipBranchPrefix: boolean().desc(
			"Use --branch exactly as given instead of namespacing it under the project branch prefix",
		),
		agent: string().desc(
			"Agent to spawn after creation. Preset id (`claude`, `codex`, …), HostAgentConfig instance UUID, or `superset`",
		),
		prompt: string().desc(
			"Initial prompt the agent starts with. Required when --agent is set",
		),
		model: string().desc(
			"Model for the spawned agent (agent-specific; omit to use the agent default)",
		),
		effort: string().desc(
			"Reasoning effort for the spawned agent (agent-specific; omit to use the agent default)",
		),
		mode: string().desc(
			"Permission mode the spawned agent's chat starts in, by the agent's own mode id (see: paradev agents list; omit to use the agent default). Fails when the agent opens as a terminal that takes no mode",
		),
		command: string().desc(
			"Shell command to run in the new workspace after creation",
		),
		attachment: string()
			.variadic()
			.desc(
				"Local file path to give the agent as an attachment. Repeatable. Only used when --agent is set",
			),
		tag: string()
			.variadic()
			.desc(
				"Reuse a tag for follow-ups (e.g. --tag auth-migration). Check existing tags if the workspace is reused. Repeatable. Incompatible with --session",
			),
	},
	run: async ({ ctx, options }) => {
		const tools = createCliToolContext(ctx, {
			host: options.host ?? undefined,
			local: options.local ?? undefined,
		});
		const organizationId = tools.organizationId;
		const defaultHostId = await resolveWorkspaceHost(
			{ host: options.host, local: options.local },
			ctx.api,
			organizationId,
		);
		if (!defaultHostId) {
			return await createCloudWorkspace({ api: ctx.api, tools, options });
		}
		if (options.environment) {
			throw new CLIError(
				"--environment applies to cloud workspaces",
				"Drop --local/--host to create in the cloud, or drop --environment for a workspace on a host",
			);
		}
		if (options.machineSize) {
			throw new CLIError(
				"--machine-size applies to cloud workspaces",
				"Drop --local/--host to create in the cloud, or drop --machine-size for a workspace on a host",
			);
		}

		const resolveTarget = () =>
			resolveHostTarget({
				requestedHostId: defaultHostId,
				organizationId,
				userJwt: ctx.bearer,
				api: ctx.api,
			});
		let target: ResolvedHostTarget | undefined;

		if (options.session && options.project !== undefined) {
			throw new CLIError("--session cannot be combined with --project");
		}
		const defaultProjectId = async () => {
			target = await resolveTarget();
			const id = await currentWorkspaceProjectId(target.client);
			if (id === undefined) {
				throw new CLIError(
					"Specify --project or --session",
					"Use --project <id> for a project workspace or --session for a project-less scratch folder. Inside a project workspace on this host, the project defaults to that workspace's project",
				);
			}
			return id;
		};
		const projectId = options.session
			? undefined
			: (options.project ?? (await defaultProjectId()));
		const isSession = projectId === undefined;
		const checkout = options.checkout ?? "worktree";
		if (checkout !== "worktree" && checkout !== "local") {
			throw new CLIError(
				`Unknown checkout "${checkout}"`,
				"Use --checkout worktree or --checkout local",
			);
		}
		if (isSession && options.checkout !== undefined) {
			throw new CLIError(
				"--checkout requires --project",
				"Sessions are project-less scratch folders with no checkout to share",
			);
		}
		if (isSession) {
			for (const [flag, value] of [
				["--branch", options.branch],
				["--pr", options.pr],
				["--base-branch", options.baseBranch],
				["--task", options.task],
				["--skip-branch-prefix", options.skipBranchPrefix || undefined],
				["--tag", options.tag?.length ? options.tag : undefined],
			] as const) {
				if (value !== undefined) {
					throw new CLIError(
						`${flag} requires --project`,
						"Sessions are project-less scratch folders with no git branch semantics",
					);
				}
			}
		} else if (checkout === "local") {
			for (const [flag, value] of [
				["--branch", options.branch],
				["--pr", options.pr],
				["--base-branch", options.baseBranch],
				["--skip-branch-prefix", options.skipBranchPrefix || undefined],
			] as const) {
				if (value !== undefined) {
					throw new CLIError(
						`${flag} cannot be combined with --checkout local`,
						"A local workspace uses the project's checkout as it is; pick --checkout worktree to check out a branch",
					);
				}
			}
		} else {
			if (options.branch && options.pr) {
				throw new CLIError(
					"Specify only one of --branch or --pr",
					"Use --branch <name> or --pr <number>",
				);
			}
			if (!options.branch && !options.pr && !options.task) {
				throw new CLIError(
					"Specify --branch, --pr, --task, or --checkout local",
					"Use --branch <name>, --pr <number>, --task <id>, or --checkout local",
				);
			}
		}

		if (options.prompt && !options.agent) {
			throw new CLIError(
				"--prompt requires --agent",
				"Pass --agent <id> alongside --prompt",
			);
		}
		if (options.agent && !options.prompt) {
			throw new CLIError(
				"--agent requires --prompt",
				"Pass --prompt <text> alongside --agent",
			);
		}
		if (options.effort && !options.agent) {
			throw new CLIError(
				"--effort requires --agent",
				"Pass --agent <id> alongside --effort",
			);
		}
		if (options.model && !options.agent) {
			throw new CLIError(
				"--model requires --agent",
				"Pass --agent <id> alongside --model",
			);
		}
		if (options.mode !== undefined && !options.agent) {
			throw new CLIError(
				"--mode requires --agent",
				"Pass --agent <id> alongside --mode",
			);
		}
		if (options.attachment && options.attachment.length > 0 && !options.agent) {
			throw new CLIError(
				"--attachment requires --agent",
				"Attachments are only meaningful when launching an agent",
			);
		}

		if (!isSession && !options.name) {
			throw new CLIError("--name is required when --project is set");
		}

		const attachmentIds = options.attachment
			? await uploadAttachments({
					target: target ?? (await resolveTarget()),
					api: ctx.api,
					paths: options.attachment,
				})
			: [];

		const { data } = await runOperation(
			workspacesCreate,
			{
				hostId: defaultHostId,
				projectId,
				session: isSession || undefined,
				name: options.name ?? undefined,
				...(checkout === "local" ? { checkout } : {}),
				branch: options.branch ?? undefined,
				pr: options.pr ?? undefined,
				taskId: options.task ?? undefined,
				baseBranch: options.baseBranch ?? undefined,
				skipBranchPrefix: options.skipBranchPrefix ?? undefined,
				tags: options.tag?.length ? options.tag : undefined,
				agents:
					options.agent && options.prompt
						? [
								{
									agent: options.agent,
									prompt: options.prompt,
									model: options.model ?? undefined,
									effort: options.effort ?? undefined,
									mode: options.mode ?? undefined,
									...(attachmentIds.length > 0 ? { attachmentIds } : {}),
								},
							]
						: undefined,
				command: options.command ?? undefined,
			},
			tools,
		);

		const result = data as HostCreateResult;
		const links = workspaceLinks(result.workspace.id);
		const kind = isSession ? "session" : "workspace";
		const summary =
			"alreadyExists" in result && result.alreadyExists
				? `Reused existing workspace "${result.workspace.name}" on host ${defaultHostId}`
				: `Created ${kind} "${result.workspace.name}" on host ${defaultHostId}`;
		return {
			data: { ...result, ...links },
			message: `${summary}\n${links.webUrl}`,
		};
	},
});
