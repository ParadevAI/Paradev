import type { I18n, MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { formatCurrency, formatNumber } from "@superset/i18n/format";
import {
	finiteSeatLimit,
	gbHourPackPricePerGbHour,
	machineSpec,
	PLAN_PRICE_CURRENCY,
	type PlanFamily,
	VERCEL_DEFAULT_DRIVE_GB,
} from "./billing";

export type ComparisonValue = string | boolean | MessageDescriptor;

export type PlanColumn = "free" | "paid" | "enterprise";

export interface ComparisonRow {
	id: string;
	label: MessageDescriptor;
	values: [
		free: ComparisonValue | null,
		paid: ComparisonValue | null,
		enterprise: ComparisonValue | null,
	];
	cloud?:
		| "gbHours"
		| "environments"
		| "largestMachine"
		| "workspaceDisk"
		| "pack";
	/** Read from the plan's catalog values, falling back to `values[1]`. */
	family?: "members";
	/** Shown in the comparison tables only, never as something an upgrade adds. */
	tableOnly?: true;
}

export interface ComparisonSection {
	id: string;
	title: MessageDescriptor;
	rows: ComparisonRow[];
}

export interface FamilyComparisonValues {
	members: string | null;
	gbHours: string | null;
	environments: string | null;
	largestMachine: string | null;
	workspaceDisk: string | null;
	pack: string | null;
}

const UNLIMITED = msg({
	message: "Unlimited",
});

const CUSTOM = msg({ message: "Custom" });

const MEMBERS_UP_TO = msg({ message: "Up to {count}", context: "members" });

const PER_SEAT = msg({ message: "{count} per seat" });

const PACK_PRICE = msg({ message: "{price} per GB-hour" });

const MACHINE_SPEC = msg({ message: "{vcpuCount} vCPU · {memory} GB" });

const DISK_GB = msg({ message: "{size} GB", context: "workspace disk" });

const DISK_TB = msg({ message: "{size} TB", context: "workspace disk" });

export const COMPARISON_SECTIONS: ComparisonSection[] = [
	{
		id: "usage",
		title: msg({
			message: "Usage",
		}),
		rows: [
			{
				id: "teamMembers",
				label: msg({
					message: "Team members",
				}),
				values: ["1", UNLIMITED, UNLIMITED],
				family: "members",
			},
			{
				id: "workspaces",
				label: msg({
					message: "Workspaces",
				}),
				values: [UNLIMITED, UNLIMITED, UNLIMITED],
			},
			{
				id: "projects",
				label: msg({
					message: "Projects",
				}),
				values: [UNLIMITED, UNLIMITED, UNLIMITED],
			},
		],
	},
	{
		id: "cloud",
		title: msg({ message: "Cloud workspaces" }),
		rows: [
			{
				id: "cloudGbHours",
				label: msg({
					message: "Cloud GB-hours per seat each month",
				}),
				values: [null, null, CUSTOM],
				cloud: "gbHours",
			},
			{
				id: "cloudEnvironments",
				label: msg({ message: "Cloud environments" }),
				values: [null, null, CUSTOM],
				cloud: "environments",
			},
			{
				id: "largestMachine",
				label: msg({ message: "Largest machine" }),
				values: [null, null, CUSTOM],
				cloud: "largestMachine",
			},
			{
				id: "workspaceDisk",
				label: msg({ message: "Disk per workspace" }),
				values: [null, null, CUSTOM],
				cloud: "workspaceDisk",
				tableOnly: true,
			},
			{
				id: "gbHourPacks",
				label: msg({
					message: "Extra GB-hours, bought as needed",
				}),
				values: [null, null, CUSTOM],
				cloud: "pack",
			},
		],
	},
	{
		id: "features",
		title: msg({
			message: "Features",
		}),
		rows: [
			{
				id: "desktopApp",
				label: msg({
					message: "Desktop app",
				}),
				values: [true, true, true],
			},
			{
				id: "localWorkspaces",
				label: msg({
					message: "Local workspaces",
				}),
				values: [true, true, true],
			},
			{
				id: "remoteAccess",
				label: msg({
					message: "Remote access",
				}),
				values: [null, true, true],
			},
			{
				id: "automations",
				label: msg({
					message: "Automations",
				}),
				values: [null, true, true],
			},
			{
				id: "mobileApp",
				label: msg({
					message: "Mobile app",
				}),
				values: [null, true, true],
			},
			{
				id: "linearIntegration",
				label: msg({
					message: "Linear integration",
				}),
				values: [null, true, true],
			},
			{
				id: "slackIntegration",
				label: msg({
					message: "Slack integration",
				}),
				values: [null, true, true],
			},
			{
				id: "teamCollaboration",
				label: msg({
					message: "Team collaboration",
				}),
				values: [null, true, true],
			},
		],
	},
	{
		id: "support",
		title: msg({
			message: "Support",
		}),
		rows: [
			{
				id: "prioritySupport",
				label: msg({
					message: "Priority support",
				}),
				values: [null, null, true],
			},
			{
				id: "uptimeSla",
				label: msg({
					message: "Uptime SLA",
				}),
				values: [null, null, true],
			},
			{
				id: "customContracts",
				label: msg({
					message: "Custom contracts",
				}),
				values: [null, null, true],
			},
		],
	},
	{
		id: "security",
		title: msg({
			message: "Security",
		}),
		rows: [
			{
				id: "sso",
				label: msg({
					message: "SSO/SAML",
				}),
				values: [null, null, true],
			},
			{
				id: "ipRestrictions",
				label: msg({
					message: "IP restrictions",
				}),
				values: [null, null, true],
			},
			{
				id: "scim",
				label: msg({
					message: "SCIM provisioning",
				}),
				values: [null, null, true],
			},
			{
				id: "auditLog",
				label: msg({
					message: "Audit log",
				}),
				values: [null, null, true],
			},
			{
				id: "soc2",
				label: msg({
					message: "SOC 2 Type II report",
				}),
				values: [null, null, true],
			},
		],
	},
];

export function familyComparisonValues(
	family: PlanFamily,
	i18n: I18n,
): FamilyComparisonValues {
	const locale = i18n.locale;
	const whole = (value: number) =>
		formatNumber(value, { maximumFractionDigits: 0 }, locale);
	const gbHoursPerSeat = family.advertisedGbHoursPerSeat;
	const memberCap = finiteSeatLimit(family.maxSeats);
	const diskGb =
		family.gbMinutesPerSeat === null
			? null
			: (family.workspaceDriveGb ?? VERCEL_DEFAULT_DRIVE_GB);
	const largest = family.largestMachineSize
		? machineSpec(family.largestMachineSize)
		: null;
	return {
		members:
			family.maxSeats === null
				? null
				: memberCap === null
					? i18n._(UNLIMITED)
					: i18n._({ ...MEMBERS_UP_TO, values: { count: whole(memberCap) } }),
		gbHours: gbHoursPerSeat ? whole(gbHoursPerSeat) : null,
		environments: family.environmentsPerSeat
			? i18n._({
					...PER_SEAT,
					values: { count: whole(family.environmentsPerSeat) },
				})
			: family.environments
				? whole(family.environments)
				: null,
		largestMachine: largest
			? i18n._({
					...MACHINE_SPEC,
					values: {
						vcpuCount: whole(largest.vcpus),
						memory: whole(largest.memoryGb),
					},
				})
			: null,
		workspaceDisk: diskGb
			? diskGb % 1024
				? i18n._({ ...DISK_GB, values: { size: whole(diskGb) } })
				: i18n._({ ...DISK_TB, values: { size: whole(diskGb / 1024) } })
			: null,
		pack:
			gbHoursPerSeat && family.pack
				? i18n._({
						...PACK_PRICE,
						values: {
							price: formatCurrency(
								gbHourPackPricePerGbHour(family.pack),
								PLAN_PRICE_CURRENCY,
								{ minimumFractionDigits: 0, maximumFractionDigits: 2 },
								locale,
							),
						},
					})
				: null,
	};
}

export function comparisonValue(
	row: ComparisonRow,
	column: PlanColumn,
	values: FamilyComparisonValues | undefined,
): ComparisonValue | null {
	if (column === "free") return row.values[0];
	if (column === "enterprise") return row.values[2];
	if (row.family) return values?.[row.family] ?? row.values[1];
	if (!row.cloud) return row.values[1];
	return values?.[row.cloud] ?? null;
}

/** The rows where `family` offers more than `current` (the free plan when null), with what it offers. */
export function comparisonAdditions(
	family: PlanFamily,
	current: PlanFamily | null,
	i18n: I18n,
): { row: ComparisonRow; value: string | true }[] {
	const text = (value: ComparisonValue | null) =>
		typeof value === "object" && value !== null ? i18n._(value) : value;
	const familyValues = familyComparisonValues(family, i18n);
	const currentValues = current
		? familyComparisonValues(current, i18n)
		: undefined;
	return COMPARISON_SECTIONS.flatMap((section) => section.rows).flatMap(
		(row) => {
			if (row.tableOnly) return [];
			const value = text(comparisonValue(row, "paid", familyValues));
			const now = text(
				comparisonValue(row, current ? "paid" : "free", currentValues),
			);
			return value === null || value === false || value === now
				? []
				: [{ row, value }];
		},
	);
}
