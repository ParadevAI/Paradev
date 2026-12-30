import { CLIError } from "@superset/cli-framework";
import type { MachineSize } from "@superset/shared/billing";
import {
	type CloudCreateResult,
	selectEnvironment,
	workspacesCreate,
} from "@superset/tools/operations/workspaces/create";
import type { ApiClient } from "../../../lib/api-client";
import { workspaceLinks } from "../../../lib/open-url";
import { type CliToolContext, runOperation } from "../../../lib/tool-context";
import { uploadToCloudStorage } from "../../../lib/upload-attachments";

/** What `ws create` parsed; the host-only flags are here only to be refused. */
export interface CloudCreateOptions {
	name?: string;
	checkout?: string;
	branch?: string;
	agent?: string;
	prompt?: string;
	model?: string;
	effort?: string;
	mode?: string;
	environment?: string;
	machineSize?: MachineSize;
	project?: string;
	session?: boolean;
	pr?: number;
	task?: string;
	baseBranch?: string;
	skipBranchPrefix?: boolean;
	tag?: string[];
	attachment?: string[];
	command?: string;
}

/**
 * Create a cloud sandbox. Provisioning is a background job, so this returns
 * with the row still in `provisioning` — `ws list --cloud` watches it.
 */
export async function createCloudWorkspace(args: {
	api: ApiClient;
	tools: CliToolContext;
	options: CloudCreateOptions;
	fetchImpl?: typeof fetch;
}): Promise<{ data: unknown; message: string }> {
	const { api, tools, options, fetchImpl } = args;

	// A cloud workspace's checkout is its environment's: no project, worktree
	// or host. Those flags mean the caller wanted a host, so say how.
	for (const [flag, value] of [
		["--checkout", options.checkout],
		["--project", options.project],
		["--session", options.session || undefined],
		["--pr", options.pr],
		["--task", options.task],
		["--skip-branch-prefix", options.skipBranchPrefix || undefined],
		["--command", options.command],
	] as const) {
		if (value !== undefined) {
			throw new CLIError(
				`${flag} does not apply to a cloud workspace`,
				"Your account creates workspaces in the cloud by default. Pass --local to create on this machine, or --host <id> for another host",
			);
		}
	}

	if (options.branch !== undefined) {
		throw new CLIError(
			"--branch does not apply to a cloud workspace",
			"A cloud workspace always works on a new branch of its own. Pass --base-branch <name> to pick the branch it starts from",
		);
	}

	// Same pairing rules as the host path.
	for (const [flag, value] of [
		["--prompt", options.prompt],
		["--model", options.model],
		["--effort", options.effort],
		["--mode", options.mode],
		[
			"--attachment",
			options.attachment?.length ? options.attachment : undefined,
		],
	] as const) {
		if (value !== undefined && !options.agent) {
			throw new CLIError(
				`${flag} requires --agent`,
				"Pass --agent <id> alongside it, or drop the flag for a sandbox that comes up idle",
			);
		}
	}
	if (options.agent && !options.prompt) {
		throw new CLIError(
			"--agent requires --prompt",
			"Pass --prompt <text> alongside --agent",
		);
	}

	if (options.attachment?.length) {
		selectEnvironment(
			await api.environment.list.query({
				organizationId: tools.organizationId,
			}),
			options.environment,
		);
	}
	const attachmentFileIds = options.attachment?.length
		? await uploadToCloudStorage({ api, paths: options.attachment, fetchImpl })
		: [];

	const { data } = await runOperation(
		workspacesCreate,
		{
			name: options.name,
			environment: options.environment,
			machineSize: options.machineSize,
			baseBranch: options.baseBranch,
			tags: options.tag?.length ? options.tag : undefined,
			agents:
				options.agent && options.prompt
					? [
							{
								agent: options.agent,
								prompt: options.prompt,
								model: options.model,
								effort: options.effort,
								mode: options.mode,
							},
						]
					: undefined,
			attachmentFileIds: attachmentFileIds.length
				? attachmentFileIds
				: undefined,
		},
		tools,
	);

	const row = data as CloudCreateResult;
	const links = workspaceLinks(row.id);
	return {
		data: { ...row, ...links },
		message: `Provisioning cloud workspace ${row.id} on branch ${row.branch}\n${links.webUrl}`,
	};
}
