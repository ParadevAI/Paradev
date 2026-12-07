import type { AppRouter } from "@superset/trpc";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { STORY_USER_ID } from "@/lib/storybook/fixtures";

type Outputs = inferRouterOutputs<AppRouter>;
type Inputs = inferRouterInputs<AppRouter>;
export type CloudPeriods = Outputs["cloud"]["periods"]["list"];
type CloudUsage = Outputs["cloud"]["usage"]["query"];
type CloudUsageRow = CloudUsage["items"][number];
type CloudBoots = Outputs["cloud"]["boots"]["list"];
type UsageInput = Inputs["cloud"]["usage"]["query"];
type WorkspaceRef = Extract<
	NonNullable<CloudUsageRow["ref"]>,
	{ status: unknown }
>;
type PersonRef = NonNullable<WorkspaceRef["owner"]>;

const RATE = 0.06;
const usd = (gbHours: number) => Math.round(gbHours * RATE * 100) / 100;

const MAYA: PersonRef = {
	id: STORY_USER_ID,
	name: "Maya Chen",
	email: "maya@northwind.dev",
	image: null,
};
const PRIYA: PersonRef = {
	id: "user_3b71d0",
	name: "Priya Natarajan",
	email: "priya@northwind.dev",
	image: null,
};
const SAM: PersonRef = {
	id: "user_9c04e2",
	name: "Sam Reyes",
	email: "sam@northwind.dev",
	image: null,
};
const THEO: PersonRef = {
	id: "user_51aa7f",
	name: "Theo Okafor",
	email: "theo@northwind.dev",
	image: null,
};
const PEOPLE = [MAYA, PRIYA, SAM, THEO];

const PERIOD_START = new Date("2026-11-18T08:00:00.000Z");
const PERIOD_END = new Date("2026-12-18T08:00:00.000Z");
const PREVIOUS_START = new Date("2026-10-18T07:00:00.000Z");
export const CLOUD_USAGE_NOW = new Date("2026-12-04T20:00:00.000Z");

interface WorkspaceSeed {
	ref: WorkspaceRef;
	gbHours: number;
	boots: number;
	failedBoots: number;
}

const seed = (
	id: string,
	name: string,
	owner: PersonRef,
	size: WorkspaceRef["size"],
	status: WorkspaceRef["status"],
	gbHours: number,
	boots: number,
): WorkspaceSeed => ({
	ref: {
		id,
		name,
		status,
		deleted: false,
		size,
		owner,
		failure:
			status === "failed"
				? {
						reason: "snapshot_expired",
						at: new Date("2026-12-02T23:47:00.000Z"),
					}
				: null,
		lastBoot: {
			endReason:
				status === "awake" ? null : status === "failed" ? "failed" : "idle",
			stoppedAt:
				status === "awake" ? null : new Date("2026-12-03T19:12:00.000Z"),
		},
	},
	gbHours,
	boots,
	failedBoots: status === "failed" ? 1 : 0,
});

const WORKSPACES: WorkspaceSeed[] = [
	seed(
		"6f1c2a90-3b4d-4e7f-9a12-0c5d8e7b1a01",
		"checkout-retry-backoff",
		PRIYA,
		"large",
		"awake",
		412.5,
		14,
	),
	seed(
		"6f1c2a90-3b4d-4e7f-9a12-0c5d8e7b1a02",
		"oauth-scopes-migration",
		SAM,
		"medium",
		"asleep",
		268,
		11,
	),
	seed(
		"6f1c2a90-3b4d-4e7f-9a12-0c5d8e7b1a03",
		"i18n-catalog-sync",
		MAYA,
		"medium",
		"asleep",
		190.4,
		9,
	),
	seed(
		"6f1c2a90-3b4d-4e7f-9a12-0c5d8e7b1a04",
		"terraform-drift-sweep",
		THEO,
		"xlarge",
		"failed",
		96,
		3,
	),
	seed(
		"6f1c2a90-3b4d-4e7f-9a12-0c5d8e7b1a05",
		"webhooks-signature-check",
		PRIYA,
		"small",
		"asleep",
		54.8,
		6,
	),
	seed(
		"6f1c2a90-3b4d-4e7f-9a12-0c5d8e7b1a06",
		"mobile-deeplinks",
		MAYA,
		"small",
		"archived",
		31.2,
		4,
	),
];

const memoryGb = (size: WorkspaceRef["size"]) =>
	({ small: 4, medium: 8, large: 16, xlarge: 32, "2xlarge": 64 })[size];

function workspaceRow({ ref, gbHours, boots, failedBoots }: WorkspaceSeed) {
	return {
		key: ref.id,
		label: ref.name,
		ref,
		workspaces: 1,
		boots,
		failedBoots,
		hours: Math.round((gbHours / memoryGb(ref.size)) * 10) / 10,
		gbHours,
		usageUsd: usd(gbHours),
	};
}

function totalOf(rows: CloudUsageRow[]) {
	const sum = (pick: (row: CloudUsageRow) => number) =>
		rows.reduce((total, row) => total + pick(row), 0);
	const gbHours = sum((row) => row.gbHours);
	return {
		workspaces: rows.length,
		boots: sum((row) => row.boots),
		failedBoots: sum((row) => row.failedBoots),
		hours: sum((row) => row.hours),
		gbHours,
		usageUsd: usd(gbHours),
	};
}

const ROWS = WORKSPACES.map(workspaceRow);
const TOTAL = totalOf(ROWS);
const RANGE = { from: PERIOD_START, to: PERIOD_END };

const DAY_WEIGHTS = [3, 5, 6, 4, 1, 1, 7, 8, 6, 9, 5, 2, 1, 8, 10, 7, 4];

function byDay(): CloudUsage {
	const weightSum = DAY_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
	const items = DAY_WEIGHTS.map((weight, index) => {
		const date = new Date(PERIOD_START);
		date.setUTCDate(date.getUTCDate() + index);
		const key = date.toISOString().slice(0, 10);
		const gbHours =
			Math.round(((TOTAL.gbHours * weight) / weightSum) * 10) / 10;
		return {
			key,
			label: key,
			ref: null,
			workspaces: null,
			boots: weight,
			failedBoots: 0,
			hours: Math.round(gbHours / 8),
			gbHours,
			usageUsd: usd(gbHours),
		};
	});
	return {
		range: RANGE,
		items,
		total: {
			...TOTAL,
			boots: items.reduce((sum, item) => sum + item.boots, 0),
			hours: items.reduce((sum, item) => sum + item.hours, 0),
			workspaces: null,
		},
		rowCount: items.length,
		nextCursor: null,
	};
}

function personDays(gbHours: number) {
	const weightSum = DAY_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
	return DAY_WEIGHTS.map((weight, index) => {
		const date = new Date(PERIOD_START);
		date.setUTCDate(date.getUTCDate() + index);
		const dayGbHours = Math.round(((gbHours * weight) / weightSum) * 10) / 10;
		return {
			day: date.toISOString().slice(0, 10),
			gbHours: dayGbHours,
			usageUsd: usd(dayGbHours),
		};
	});
}

function byPerson(): CloudUsage {
	const items = PEOPLE.map((person) => {
		const own = ROWS.filter((row) => row.ref.owner?.id === person.id);
		return {
			key: person.id,
			label: person.name,
			ref: person,
			...totalOf(own),
			days: personDays(totalOf(own).gbHours),
		};
	}).sort((a, b) => b.gbHours - a.gbHours);
	return {
		range: RANGE,
		items,
		total: TOTAL,
		rowCount: items.length,
		nextCursor: null,
	};
}

function compareRows(
	a: CloudUsageRow & { ref: WorkspaceRef },
	b: CloudUsageRow & { ref: WorkspaceRef },
	input: UsageInput,
): number {
	const sort = input.sort ?? "gbHours";
	const direction = (input.order ?? "desc") === "asc" ? 1 : -1;
	if (sort === "name") return direction * a.ref.name.localeCompare(b.ref.name);
	if (sort === "status")
		return direction * a.ref.status.localeCompare(b.ref.status);
	return direction * (a[sort] - b[sort]);
}

function byWorkspace(input: UsageInput): CloudUsage {
	const matching = ROWS.filter(
		(row) =>
			(!input.workspace || row.ref.id === input.workspace) &&
			(!input.user || row.ref.owner?.id === input.user) &&
			(!input.status || input.status.includes(row.ref.status)) &&
			(!input.size || row.ref.size === input.size) &&
			(!input.search || row.label.includes(input.search)),
	);
	const sorted = [...matching].sort((a, b) => compareRows(a, b, input));
	const items = sorted.slice(0, input.limit ?? sorted.length);
	return {
		range: RANGE,
		items,
		total: totalOf(matching),
		rowCount: matching.length,
		nextCursor: null,
	};
}

/** `cloud.usage.query` for Northwind's open period, grouped as the input asks. */
export function answerCloudUsage(input: unknown): CloudUsage {
	const usageInput = input as UsageInput;
	if (usageInput.groupBy === "billingDay") return byDay();
	if (usageInput.groupBy === "user") return byPerson();
	return byWorkspace(usageInput);
}

export const CLOUD_PERIODS: CloudPeriods = {
	items: [
		{
			id: "2026-11-18",
			start: PERIOD_START,
			end: PERIOD_END,
			closed: false,
			allowance: {
				includedGbHours: 4800,
				usedGbHours: TOTAL.gbHours,
				overageGbHours: 0,
				prepaidRemainingGbHours: 0,
				resetsAt: PERIOD_END,
				usedUsd: TOTAL.usageUsd,
				includedUsd: usd(4800),
				overageUsd: 0,
				seats: 4,
				bought: null,
				freeCredits: null,
				extraUsageLimit: { gbHours: 5000, usd: usd(5000) },
				limitReached: false,
			},
			unavailable: [],
			metrics: TOTAL,
		},
		{
			id: "2026-10-18",
			start: PREVIOUS_START,
			end: PERIOD_START,
			closed: true,
			allowance: null,
			unavailable: [{ field: "allowance", reason: "closed_period" }],
			metrics: { ...TOTAL, gbHours: 2210.6, usageUsd: usd(2210.6) },
		},
	],
	nextCursor: null,
	ratePerGbHour: RATE,
	boughtPerGbHour: null,
};

const withOpenAllowance = (
	change: Partial<NonNullable<CloudPeriods["items"][number]["allowance"]>>,
	gbHours = TOTAL.gbHours,
): CloudPeriods => ({
	...CLOUD_PERIODS,
	items: CLOUD_PERIODS.items.map((period, index) =>
		index === 0 && period.allowance
			? {
					...period,
					allowance: { ...period.allowance, ...change },
					metrics: { ...period.metrics, gbHours, usageUsd: usd(gbHours) },
				}
			: period,
	),
});

/** The open period with 500 bought GB-hours ($30), none used yet. */
export const TOPPED_UP_CLOUD_PERIODS = withOpenAllowance({
	prepaidRemainingGbHours: 500,
	bought: { usedGbHours: 0, totalGbHours: 500, usedUsd: 0, totalUsd: usd(500) },
});

/** The open period with the whole allowance used and no overage allowed. */
export const USED_UP_CLOUD_PERIODS = withOpenAllowance(
	{
		usedGbHours: 4800,
		usedUsd: usd(4800),
		extraUsageLimit: { gbHours: 0, usd: 0 },
		limitReached: true,
	},
	4800,
);

/** The open period of an unlimited plan: nothing included or capped, the period's own usage. */
export const UNLIMITED_CLOUD_PERIODS = withOpenAllowance({
	includedGbHours: null,
	includedUsd: null,
	extraUsageLimit: null,
});

/** The open period as a member sees it: no allowance. */
export const MEMBER_CLOUD_PERIODS: CloudPeriods = {
	...CLOUD_PERIODS,
	items: CLOUD_PERIODS.items.map((period) => ({
		...period,
		allowance: null,
		unavailable: [{ field: "allowance", reason: "owners_and_admins_only" }],
	})),
};

export const CHECKOUT_WORKSPACE_ID = "6f1c2a90-3b4d-4e7f-9a12-0c5d8e7b1a01";

const BOOT_STARTS = [
	["2026-12-04T16:05:00.000Z", null, null],
	["2026-12-03T15:40:00.000Z", "2026-12-03T19:12:00.000Z", "idle"],
	["2026-12-02T17:20:00.000Z", "2026-12-02T18:02:00.000Z", "user"],
	["2026-12-01T14:55:00.000Z", "2026-12-01T20:31:00.000Z", "idle"],
	["2026-11-28T09:10:00.000Z", "2026-11-28T09:58:00.000Z", "restarted"],
] as const;

export const CHECKOUT_BOOTS: CloudBoots = {
	range: RANGE,
	items: BOOT_STARTS.map(([startedAt, stoppedAt, endReason], index) => {
		const minutes = stoppedAt
			? (Date.parse(stoppedAt) - Date.parse(startedAt)) / 60_000
			: 95;
		const gbHours = (minutes / 60) * 16;
		return {
			id: `boot_${index + 1}`,
			sessionId: null,
			workspace: { id: CHECKOUT_WORKSPACE_ID, name: "checkout-retry-backoff" },
			user: PRIYA,
			startedAt: new Date(startedAt),
			stoppedAt: stoppedAt ? new Date(stoppedAt) : null,
			minutes,
			size: "large",
			memoryGb: 16,
			vcpus: 8,
			endReason,
			gbHours,
			usageUsd: usd(gbHours),
		};
	}),
	nextCursor: null,
};
