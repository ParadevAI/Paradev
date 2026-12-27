import { automationGroupInputSchema } from "@superset/shared/automation-group";
import { MACHINE_SIZES } from "@superset/shared/billing";
import {
	describeEnvironments,
	selectCloudEnvironment,
	startableCloudEnvironments,
} from "@superset/shared/cloud-environments";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { workspaceTagsInputSchema } from "@superset/shared/workspace-tags";
import { z } from "zod";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { formatAutomationDate } from "./format";
import { automationModelInput } from "./shared-inputs";
import { assertTriggersConnected } from "./trigger-connections";
import { triggersInput } from "./triggers-input";

async function defaultCloudEnvironmentId(ctx: ToolContext): Promise<string> {
	const environments = await ctx.api.environment.list.query({
		organizationId: ctx.organizationId,
	});
	const environment = selectCloudEnvironment(environments, undefined);
	if (environment) return environment.id;
	const startable = startableCloudEnvironments(environments);
	throw new ToolError(
		startable.length === 0
			? "No environment with repositories in this organization"
			: "Choose the environment each run's cloud workspace starts from",
		startable.length === 0
			? "Create one in Settings → Environments"
			: `Pass environmentId or cloudWorkspaceId, one of: ${describeEnvironments(startable)}`,
	);
}

export const automationsCreate = defineOperation({
	name: "automations_create",
	cli: ["automations", "create"],
	title: "Create automation",
	description:
		"Create an automation that runs an agent on a schedule, on an external event, or both. Provide either `rrule` (a schedule) or `triggers` (the full trigger set, which may include event triggers). Pass v2ProjectId (run in a fresh workspace), v2WorkspaceId (reuse an existing workspace), or neither to run each time in a fresh project-less session workspace — call projects_list or workspaces_list first to get IDs. `agent` is the host-agent instance id (or presetId fallback) that runs the prompt. Triggers for an integration the caller has not connected are refused.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		name: z.string().min(1).max(200).describe("Human name for the automation."),
		prompt: z
			.string()
			.min(1)
			.max(100_000)
			.describe("Prompt the agent runs (markdown)."),
		agent: z
			.string()
			.min(1)
			.max(200)
			.describe(
				"Host agent instance id (UUID from Settings > Terminal > Terminal scripts) or presetId (e.g. 'claude', 'codex'). A cloud automation runs 'claude' or 'codex'.",
			),
		model: automationModelInput,
		targetHostId: z
			.string()
			.min(1)
			.nullish()
			.describe(
				"Host that should run the automation. Defaults to the owner's online host. 'cloud' runs it in a cloud workspace: pass environmentId to start one per run, cloudWorkspaceId to reuse one, or both.",
			),
		cloudWorkspaceId: z
			.string()
			.uuid()
			.nullish()
			.describe(
				"With targetHostId 'cloud': the cloud workspace to reuse every run.",
			),
		environmentId: z
			.string()
			.uuid()
			.nullish()
			.describe(
				"With targetHostId 'cloud': the environment each run's cloud workspace starts from.",
			),
		machineSize: z
			.enum(MACHINE_SIZES)
			.optional()
			.describe(
				"With targetHostId 'cloud': machine size of each run's new cloud workspace. `small`, `medium` or `large` (the default); `xlarge` and `2xlarge` where the plan includes them.",
			),
		v2ProjectId: z
			.string()
			.uuid()
			.nullish()
			.describe(
				"Project UUID. Omit both this and v2WorkspaceId for session mode (fresh project-less session workspace per run).",
			),
		v2WorkspaceId: z
			.string()
			.uuid()
			.nullish()
			.describe(
				"Workspace UUID to reuse. Pass targetHostId with it — required for session workspaces (no cloud record to resolve the host from).",
			),
		rrule: z
			.string()
			.min(1)
			.max(500)
			.optional()
			.describe(
				"RFC 5545 RRULE body, no DTSTART prefix. Example: FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0. Omit when passing `triggers`.",
			),
		dtstart: z
			.string()
			.datetime({ offset: true })
			.optional()
			.describe("First scheduled fire (ISO 8601). Defaults to now."),
		timezone: z
			.string()
			.min(1)
			.optional()
			.describe(
				"IANA timezone (e.g. America/New_York). Required with `rrule`.",
			),
		triggers: triggersInput,
		continueAgentSession: z
			.boolean()
			.optional()
			.describe(
				"Deliver each run's prompt into the agent session the previous run left behind instead of starting another beside it. With no pinned v2WorkspaceId or cloudWorkspaceId, the first run's workspace is kept and reused, since that is where the session lives. Use for an automation that should build up one conversation (triaging items one by one) rather than starting clean each time.",
			),
		tags: workspaceTagsInputSchema
			.optional()
			.describe(
				"Workspace tags applied to each run's created workspace; each tag files it into a sidebar folder of the same name. Defaults to ['automation'] so runs group out of the box.",
			),
		group: automationGroupInputSchema
			.optional()
			.describe(
				"Group the automation is listed under in the automations table. Omit to leave it ungrouped. At most 64 characters; a name matching an existing group in any case joins that group.",
			),
	}),
	async run(input, ctx) {
		await assertTriggersConnected(ctx.api, ctx.organizationId, input.triggers);
		const needsEnvironment =
			input.targetHostId === CLOUD_HOST_ID &&
			!input.environmentId &&
			!input.cloudWorkspaceId;
		return ctx.api.automation.create.mutate({
			...input,
			...(needsEnvironment
				? { environmentId: await defaultCloudEnvironmentId(ctx) }
				: {}),
		});
	},
	summary(output) {
		const created = `Created automation "${output.name}" (${output.id})`;
		return output.nextRunAt
			? `${created}\nNext run: ${formatAutomationDate(output.nextRunAt, output.timezone)}`
			: created;
	},
});
