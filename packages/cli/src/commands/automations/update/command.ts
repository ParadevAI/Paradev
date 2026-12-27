import { boolean, CLIError, positional, string } from "@superset/cli-framework";
import { MACHINE_SIZES } from "@superset/shared/billing";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { automationsUpdate } from "@superset/tools/operations/automations/update";
import { command } from "../../../lib/command";
import { resolveHostFilter } from "../../../lib/host-target";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { resolveAutomationTarget } from "../resolveAutomationTarget";
import {
	refuseHostFlagsForCloud,
	resolveCloudAutomationTarget,
	splitCloudHost,
} from "../resolveCloudAutomationTarget";
import { resolveTriggers } from "../resolveTriggers";
import { toIsoDateTime } from "../toIsoDateTime";

export default command({
	description: "Update an automation (name, schedule, triggers, agent, host)",
	args: [positional("id").required().desc("Automation id")],
	options: {
		name: string().desc("New name"),
		rrule: string().desc("New RRule body (RFC 5545)"),
		triggers: string().desc(
			"Replace the whole trigger set with this JSON array. See --triggers-file",
		),
		triggersFile: string().desc(
			"Path to a JSON file holding the replacement trigger set. Fetch the current set with `paradev automations get <id>` and resend the entries you want to keep, with their `id`, or they are deleted",
		),
		timezone: string().desc("New IANA timezone"),
		dtstart: string().desc("New ISO 8601 start anchor"),
		clearModel: boolean().desc("Use the agent default model"),
		model: string().desc(
			"Model id for the selected agent. With --continue-session, only a live chat using this model can continue.",
		),
		agent: string().desc(
			"New host agent instance id or presetId (e.g. claude, codex, superset).",
		),
		host: string().desc("New target host id, or `cloud` for --cloud"),
		local: boolean().desc("Retarget the automation to this machine"),
		project: string().desc("New v2 project id"),
		workspace: string().desc(
			"New v2 workspace id. With --cloud, a cloud workspace id",
		),
		cloud: boolean().desc(
			"Run in the cloud: each run starts a cloud workspace from --environment, or reuses the one --workspace names",
		),
		environment: string().desc(
			"Id of the environment each run's cloud workspace starts from. Implies --cloud",
		),
		machineSize: string()
			.enum(...MACHINE_SIZES)
			.desc(
				"Machine size of each run's new cloud workspace: `small`, `medium` or `large` (the default); `xlarge` and `2xlarge` where your plan includes them. Only for a cloud automation",
			),
		continueSession: boolean().desc(
			"Continue the agent session the previous run left (--continue-session) or start a new one each run (--no-continue-session). With no pinned workspace, the next run's workspace is kept for the runs after it",
		),
		session: boolean().desc(
			"Switch to session mode: no project, each run creates a project-less session workspace",
		),
		enabled: boolean().desc("Enable or pause the automation"),
		tag: string()
			.variadic()
			.desc(
				"Replace the tag set applied to each run's created workspace. Repeatable",
			),
		clearTags: boolean().desc("Remove every tag from the automation"),
		group: string().desc(
			"Move the automation to this group in the automations table",
		),
		clearGroup: boolean().desc("Remove the automation from its group"),
	},
	run: async ({ ctx, args, options }) => {
		const id = args.id as string;

		// Validate before any mutation — setEnabled below must not run for a
		// rejected invocation.
		if (options.session && (options.workspace || options.project)) {
			throw new CLIError(
				"--session cannot be combined with --project or --workspace",
			);
		}
		if (options.tag?.length && options.clearTags) {
			throw new CLIError(
				"Cannot combine --tag and --clear-tags",
				"Pass one or the other",
			);
		}

		if (options.model !== undefined && options.clearModel) {
			throw new CLIError("Cannot combine --model and --clear-model");
		}

		if (options.group && options.clearGroup) {
			throw new CLIError(
				"Cannot combine --group and --clear-group",
				"Pass one or the other",
			);
		}

		if (options.rrule && (options.triggers || options.triggersFile)) {
			throw new CLIError(
				"Pass a schedule either as --rrule or inside the trigger set, not both",
				"The server refuses the combination; add a schedule trigger to the set instead.",
			);
		}

		const triggers = resolveTriggers(options);
		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});

		const hostFlag = splitCloudHost(options.host);
		const cloudRequested = Boolean(options.cloud || hostFlag.cloud);
		const targetHostId = resolveHostFilter({
			host: hostFlag.host,
			local: options.local ?? undefined,
		});

		// A cloud automation stays in the cloud unless a host is named. Only a
		// move into the cloud must name an environment or a workspace.
		const current =
			!targetHostId &&
			(options.workspace !== undefined ||
				options.project !== undefined ||
				options.session ||
				options.tag?.length ||
				options.clearTags ||
				options.machineSize ||
				(cloudRequested && !options.environment))
				? await ctx.api.automation.get.query({ id })
				: null;
		const alreadyCloud = current?.targetHostId === CLOUD_HOST_ID;
		const cloud = Boolean(
			cloudRequested || options.environment || alreadyCloud,
		);
		if (options.machineSize && !cloud) {
			throw new CLIError(
				"--machine-size applies to cloud automations",
				"Pass --cloud to run it in the cloud, or drop --machine-size",
			);
		}
		if (cloud) {
			refuseHostFlagsForCloud({
				"--host": hostFlag.host,
				"--local": options.local,
				"--project": options.project,
				"--session": options.session,
				"--tag": options.tag?.length ? options.tag : undefined,
				"--clear-tags": options.clearTags,
			});
		}

		// Retargeting (--workspace or --project) re-derives targetHostId +
		// v2ProjectId; the resource must exist on the target host.
		let target:
			| { targetHostId: string; v2ProjectId: string | null }
			| undefined;
		let cloudTarget:
			| Awaited<ReturnType<typeof resolveCloudAutomationTarget>>["target"]
			| undefined;
		if (cloud) {
			cloudTarget = (
				await resolveCloudAutomationTarget({
					api: ctx.api,
					organizationId: tools.organizationId,
					environment: options.environment ?? undefined,
					workspaceId: options.workspace ?? undefined,
					requirePlacement: !alreadyCloud,
				})
			).target;
		} else if (options.workspace || options.project) {
			target = await resolveAutomationTarget({
				organizationId: tools.organizationId,
				userJwt: ctx.bearer,
				api: ctx.api,
				hostId: targetHostId,
				workspaceId: options.workspace ?? undefined,
				projectId: options.project ?? undefined,
			});
		}

		return runOperation(
			automationsUpdate,
			{
				id,
				name: options.name ?? undefined,
				rrule: options.rrule ?? undefined,
				timezone: options.timezone ?? undefined,
				dtstart: toIsoDateTime(options.dtstart),
				agent: options.agent ?? undefined,
				model: options.clearModel ? null : (options.model ?? undefined),
				enabled: options.enabled ?? undefined,
				...(triggers ? { triggers } : {}),
				...(targetHostId !== undefined ? { targetHostId } : {}),
				...(options.project !== undefined
					? { v2ProjectId: options.project }
					: {}),
				...(options.workspace !== undefined && !cloud
					? { v2WorkspaceId: options.workspace }
					: {}),
				// Session mode clears both the project and any workspace pin.
				...(options.session ? { v2ProjectId: null, v2WorkspaceId: null } : {}),
				...(options.continueSession === undefined
					? {}
					: { continueAgentSession: options.continueSession }),
				...(options.machineSize ? { machineSize: options.machineSize } : {}),
				// --tag replaces the whole set; --clear-tags empties it.
				...(options.clearTags
					? { tags: [] }
					: options.tag?.length
						? { tags: options.tag }
						: {}),
				...(options.clearGroup
					? { group: null }
					: options.group
						? { group: options.group }
						: {}),
				...target,
				...cloudTarget,
			},
			tools,
		);
	},
});
