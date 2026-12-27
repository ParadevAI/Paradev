import { readFileSync } from "node:fs";
import { boolean, CLIError, string } from "@superset/cli-framework";
import { MACHINE_SIZES } from "@superset/shared/billing";
import { automationsCreate } from "@superset/tools/operations/automations/create";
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

const DEFAULT_TIMEZONE =
	Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export default command({
	description: "Create an automation that runs on a schedule or on events",
	options: {
		name: string().required().desc("Human-readable automation name"),
		prompt: string().desc("Prompt to send to the agent"),
		promptFile: string().desc("Path to a file containing the prompt"),
		rrule: string().desc(
			"RFC 5545 RRULE body, e.g. FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0. Omit when passing --triggers",
		),
		triggers: string().desc(
			"Trigger set as a JSON array, for event triggers (Slack, GitHub, Linear, ...). See --triggers-file",
		),
		triggersFile: string().desc(
			"Path to a JSON file holding the trigger set. Run `paradev automations trigger-options --group slack` to resolve the ids a scope filters on",
		),
		timezone: string().desc(`IANA timezone (default: host TZ, else UTC)`),
		dtstart: string().desc("ISO 8601 start anchor (default: now)"),
		project: string().desc(
			"v2 project id for new-workspace-per-run mode. Omit (with no --workspace) to create a project-less session per run",
		),
		workspace: string().desc(
			"existing v2 workspace id — reuses it every run. With --cloud, a cloud workspace id",
		),
		cloud: boolean().desc(
			"Run in the cloud: each run starts a cloud workspace from --environment, or reuses the one --workspace names",
		),
		environment: string().desc(
			"Id of the environment each run's cloud workspace starts from. Implies --cloud; required when several environments have repositories",
		),
		machineSize: string()
			.enum(...MACHINE_SIZES)
			.desc(
				"Machine size of each run's new cloud workspace: `small`, `medium` or `large` (the default); `xlarge` and `2xlarge` where your plan includes them. Implies --cloud",
			),
		continueSession: boolean().desc(
			"Deliver each run's prompt into the agent session the previous run left, instead of starting another. Without --workspace, the first run's workspace is kept for the next runs",
		),
		host: string().desc(
			"Host the target project/workspace lives on, or `cloud` for --cloud (default: this machine)",
		),
		local: boolean().desc("Run the automation on this machine (the default)"),
		model: string().desc(
			"Model id for the selected agent. With --continue-session, only a live chat using this model can continue.",
		),
		agent: string()
			.default("claude")
			.desc("Host agent instance id or presetId (claude, codex, ...)."),
		tag: string()
			.variadic()
			.desc(
				"Workspace tag applied to each run's created workspace. Repeatable. Each tag files the workspace into a sidebar folder of the same name",
			),
		group: string().desc(
			"Group the automation is listed under in the automations table",
		),
	},
	run: async ({ ctx, options }) => {
		const prompt = options.prompt
			? options.prompt
			: options.promptFile
				? readFileSync(options.promptFile, "utf-8").trim()
				: null;
		if (!prompt) {
			throw new Error("Provide --prompt <text> or --prompt-file <path>");
		}

		const triggers = resolveTriggers(options);
		if (!triggers && !options.rrule) {
			throw new CLIError(
				"An automation needs something to fire it",
				"Pass --rrule <RRULE> for a schedule, or --triggers-file <path> for event triggers",
			);
		}

		const tools = createCliToolContext(ctx, {
			host: undefined,
			local: undefined,
		});
		const { organizationId } = tools;
		const hostFlag = splitCloudHost(options.host);
		const cloud = Boolean(
			options.cloud ||
				hostFlag.cloud ||
				options.environment ||
				options.machineSize,
		);
		if (cloud) {
			refuseHostFlagsForCloud({
				"--host": hostFlag.host,
				"--local": options.local,
				"--project": options.project,
				"--tag": options.tag?.length ? options.tag : undefined,
			});
		}
		const cloudTarget = cloud
			? await resolveCloudAutomationTarget({
					api: ctx.api,
					organizationId,
					environment: options.environment ?? undefined,
					workspaceId: options.workspace ?? undefined,
					requirePlacement: true,
				})
			: null;
		const target = cloudTarget
			? cloudTarget.target
			: {
					...(await resolveAutomationTarget({
						organizationId,
						userJwt: ctx.bearer,
						api: ctx.api,
						hostId: resolveHostFilter({
							host: hostFlag.host,
							local: options.local ?? undefined,
						}),
						workspaceId: options.workspace ?? undefined,
						projectId: options.project ?? undefined,
					})),
					v2WorkspaceId: options.workspace ?? undefined,
				};

		const { data, message } = await runOperation(
			automationsCreate,
			{
				name: options.name,
				prompt,
				agent: options.agent,
				model: options.model ?? undefined,
				...target,
				continueAgentSession: options.continueSession ?? undefined,
				...(options.machineSize ? { machineSize: options.machineSize } : {}),
				rrule: options.rrule ?? undefined,
				dtstart: toIsoDateTime(options.dtstart),
				timezone: options.timezone ?? DEFAULT_TIMEZONE,
				...(triggers ? { triggers } : {}),
				...(options.tag?.length ? { tags: options.tag } : {}),
				...(options.group ? { group: options.group } : {}),
			},
			tools,
		);
		if (!cloudTarget || !message) return { data, message };
		const [created, ...schedule] = message.split("\n");
		return {
			data,
			message: [created, `Runs ${cloudTarget.placement}`, ...schedule].join(
				"\n",
			),
		};
	},
});
