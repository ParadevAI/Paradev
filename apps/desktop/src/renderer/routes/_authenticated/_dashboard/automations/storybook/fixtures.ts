import type { RouterOutputs } from "@superset/trpc";
import { TRPCClientError } from "@trpc/client";
import { fn } from "storybook/test";

export const now = new Date("2026-12-04T17:00:00Z");
const schedule = {
	kind: "schedule" as const,
	rrule: "FREQ=DAILY;BYHOUR=9;BYMINUTE=0",
	timezone: "America/Chicago",
	dtstart: "2026-11-02T15:00:00.000Z",
};
const prompt =
	"Review the last 24 hours of merged pull requests. Summarize customer-facing changes and flag anything that needs a follow-up. Link each item to its pull request.";
const base = {
	id: "digest",
	name: "Daily release digest",
	prompt,
	organizationId: "team",
	ownerUserId: "owner",
	group: null,
	enabled: true,
	archivedAt: null,
	createdAt: now,
	updatedAt: now,
	agent: "claude",
	model: null,
	targetHostId: "local",
	v2ProjectId: "project",
	v2WorkspaceId: null,
	cloudWorkspaceId: null,
	environmentId: null,
	machineSize: null,
	tags: ["automation"],
	continueAgentSession: false,
	reuseWorkspace: false,
	rrule: schedule.rrule,
	timezone: schedule.timezone,
	dtstart: new Date(schedule.dtstart),
	nextRunAt: new Date("2026-12-05T15:00:00Z"),
	triggerCount: 1,
	scheduleText: "Every day at 9 AM",
	triggers: [
		{
			id: "11111111-1111-4111-8111-111111111111",
			kind: "schedule" as const,
			config: schedule,
			connectionId: null,
			nextRunAt: new Date("2026-12-05T15:00:00Z"),
			secretPrefix: null,
			secretRotatedAt: null,
		},
	],
};
type Automation = RouterOutputs["automation"]["get"] & { prompt: string };
function initialRows(): Automation[] {
	return [
		base,
		{
			...base,
			id: "sonnet",
			targetHostId: null,
			name: "Triage production issues",
			model: "sonnet",
			prompt:
				"Review new issues from the past day. Group related reports and identify any regressions that need immediate attention.",
		},
		{
			...base,
			id: "review",
			name: "Review flaky tests",
			prompt:
				"Investigate intermittent failures in CI and suggest a regression test.",
			agent: "codex",
			model: "gpt-6.3-astra",
			tags: ["automation", "qa"],
		},
		{
			...base,
			id: "docs",
			model: "private-model-v1",
			name: "Check documentation links",
			prompt:
				"Check the documentation for broken links and report their locations.",
			enabled: false,
			v2WorkspaceId: "workspace",
			continueAgentSession: true,
		},
		{
			...base,
			id: "cloud",
			name: "Summarize deployments",
			targetHostId: "cloud",
			environmentId: "environment",
			v2ProjectId: null,
		},
		{
			...base,
			id: "archived",
			name: "Weekly changelog",
			archivedAt: now,
			enabled: false,
		},
		{
			...base,
			id: "team",
			name: "Team release notes",
			ownerUserId: "teammate",
			model: "sonnet",
		},
	];
}
let rows = initialRows();
let nextTriggerId = 1;
export function resetRows(empty = false) {
	rows = empty ? [] : initialRows();
	nextTriggerId = 1;
}
function get({ id }: { id: string }) {
	const row = rows.find((row) => row.id === id);
	if (id === "other-org") {
		throw TRPCClientError.from({
			error: {
				code: -32003,
				message: "Switch to Acme to view this automation.",
				data: {
					code: "FORBIDDEN",
					i18nParams: { organizationName: "Acme", organizationId: "acme" },
				},
			},
		});
	}
	if (!row) {
		throw TRPCClientError.from({
			error: {
				code: -32004,
				message: "Automation not found",
				data: { code: "NOT_FOUND" },
			},
		});
	}
	return row;
}
const update = fn(async (patch: Partial<Automation> & { id: string }) => {
	const current = get(patch);
	const next = {
		...current,
		...patch,
		triggers:
			patch.triggers?.map((trigger) => ({
				...trigger,
				id: trigger.id ?? `saved-${nextTriggerId++}`,
				kind: trigger.config.kind,
			})) ?? current.triggers,
	};
	rows = rows.map((row) => (row.id === patch.id ? next : row));
	return next;
});
export const apiTrpcClient = {
	automation: {
		update: { mutate: update },
		setEnabled: { mutate: update },
		setGroup: { mutate: update },
		create: {
			mutate: fn(async (input: Partial<Automation>) => {
				const next = {
					...base,
					...input,
					id: `new-${rows.length}`,
					rrule: input.rrule ?? null,
					triggers: input.triggers ?? [],
					triggerCount: input.triggers?.length ?? 0,
				};
				rows = [next, ...rows];
				return next;
			}),
		},
		archive: {
			mutate: ({ id }: { id: string }) =>
				update({ id, archivedAt: now, enabled: false }),
		},
		unarchive: {
			mutate: ({ id }: { id: string }) => update({ id, archivedAt: null }),
		},
		deleteArchived: {
			mutate: async ({ id }: { id: string }) => {
				rows = rows.filter((row) => row.id !== id);
			},
		},
		runNow: { mutate: fn(async () => ({ runId: "run" })) },
		versions: {
			list: {
				query: async ({ automationId }: { automationId: string }) => [
					{
						id: automationId,
						authorName: "Sam Rivera",
						source: "human",
						updatedAt: now,
					},
				],
			},
			getContent: {
				query: async ({ versionId }: { versionId: string }) => ({
					content: get({ id: versionId }).prompt,
				}),
			},
			restore: {
				mutate: fn(async ({ versionId }: { versionId: string }) => ({
					id: versionId,
				})),
			},
		},
	},
};
const runs = [
	"dispatched",
	"skipped_offline",
	"dispatch_failed",
	"dispatched",
].map((status, i) => ({
	id: `run-${i}`,
	automationId: i === 1 ? "review" : "digest",
	scheduledFor: new Date(now.getTime() - 7200000 - i * 86400000),
	title: i === 1 ? "Review flaky tests" : base.name,
	automationName: i === 1 ? "Review flaky tests" : base.name,
	status,
	createdAt: new Date(now.getTime() - 7200000 - i * 86400000),
	canRetry: status !== "dispatched",
	hasPayload: i === 0,
	triggerKind: "schedule",
	error:
		status === "dispatched"
			? null
			: i === 1
				? "Device offline"
				: "The selected agent could not start",
	errorCode: i === 1 ? "host_offline" : null,
}));
function answer<T>(resolve: (input: T) => unknown) {
	return (input: unknown) => resolve(input as T);
}
export const answers = {
	"automation.list": answer((input?: { archived?: boolean }) =>
		rows.filter((row) => Boolean(row.archivedAt) === Boolean(input?.archived)),
	),
	"automation.get": answer(get),
	"automation.getPrompt": answer((input: { id: string }) => ({
		prompt: get(input).prompt,
	})),
	"automation.listOrgRuns": answer(
		({ automationId, status }: { automationId?: string; status?: string }) => ({
			runs: runs.filter(
				(run) =>
					(!automationId || run.automationId === automationId) &&
					(!status ||
						status === "all" ||
						(status === "unsuccessful"
							? run.canRetry
							: run.status ===
								(status === "missed" ? "skipped_offline" : "dispatch_failed"))),
			),
			nextCursor: null,
		}),
	),
	"automation.runPayload": () => ({ payload: { event: "release.created" } }),
	"automation.latestRuns": () => runs.slice(0, 2),
	"automation.orgRunStats": () => ({
		succeeded: 28,
		failed: 1,
		missed: 1,
		buckets: [
			1, 0, 3, 1, 0, 2, 1, 0, 1, 1, 0, 1, 2, 2, 0, 1, 1, 0, 2, 1, 0, 1, 2, 0, 1,
			1, 2, 2,
		],
	}),
	"organization.listMembers": () =>
		["owner", "teammate"].map((id, i) => ({
			userId: id,
			user: {
				id,
				name: i ? "Alex Chen" : "Sam Rivera",
				email: `${id}@example.com`,
			},
		})),
	"userSettings.get": () => ({ experimentalChat: false }),
	"environment.list": () => [
		{ id: "environment", name: "Web app", repositories: [{ id: "repo" }] },
	],
	"integration.connectionStatus": () => ({}),
};
