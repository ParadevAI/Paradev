import { billingUsesAutumn } from "@superset/auth/autumn";
import {
	listRatePerGbHour,
	type OrganizationBilling,
	organizationBilling,
} from "@superset/auth/billing";
import { allowanceOf } from "@superset/auth/billing/cloud-usage";
import { db } from "@superset/db/client";
import {
	type CloudBillingAnchor,
	type CloudUsageScope,
	cloudBillingAnchor,
	cloudBillingPeriod,
	cloudBillingPeriodIndex,
	listCloudBoots,
	queryCloudUsage,
	queryCloudUsageByPeriod,
} from "@superset/db/cloud-usage-query";
import { organizations } from "@superset/db/schema";
import {
	cloudBootsOutputSchema,
	cloudPeriodsOutputSchema,
	cloudUsageOutputSchema,
} from "@superset/shared/cloud-usage-api";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import type { TRPCRouterRecord } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { userError } from "../../i18n-error";
import { posthog } from "../../lib/analytics";
import { decodeCursor, encodeCursor } from "../../lib/cursor";
import { organizationFlagEnabled } from "../../lib/feature-flags";
import { personProcedure } from "../../trpc";
import { storedCloudWorkspaceStatuses } from "../cloud-workspace/client-status";
import { requireActiveOrgRole } from "../utils/active-org";
import {
	bootKeysetSchema,
	type CloudListFilters,
	type CloudRange,
	cloudBootsInputSchema,
	cloudPeriodsInputSchema,
	cloudUsageInputSchema,
	type RangePreset,
	type UsageKeyset,
	usageKeysetSchemas,
} from "./schema";

export interface CloudDeps {
	db: Parameters<typeof queryCloudUsage>[0] &
		NonNullable<Parameters<typeof requireActiveOrgRole>[1]>;
	/** Null when billing is not Autumn. */
	billing: (
		organizationId: string,
	) => Promise<Pick<
		OrganizationBilling,
		"tier" | "cloudUsage" | "startedAt"
	> | null>;
	/** For an organization with no paid plan or an unlimited one; null when the price cannot be known. */
	listRatePerGbHour: () => Promise<number | null>;
	flags: Parameters<typeof organizationFlagEnabled>[0];
}

const HOUR_MS = 60 * 60 * 1000;
const PRESET_MS: Record<RangePreset, number> = {
	"24h": 24 * HOUR_MS,
	"7d": 7 * 24 * HOUR_MS,
	"30d": 30 * 24 * HOUR_MS,
	"90d": 90 * 24 * HOUR_MS,
};

function noAllowance(reason: "closed_period" | "owners_and_admins_only") {
	return {
		allowance: null,
		unavailable: [{ field: "allowance", reason } as const],
	};
}

function periodId(start: Date): string {
	return start.toISOString().slice(0, 10);
}

function cursorNotValid() {
	return userError({
		code: "BAD_REQUEST",
		message:
			"That cursor could not be read. Drop it to start from the first page.",
		i18nKey: "serverError.cloud.cursorNotValid",
	});
}

const CURSOR_FILTER_KEYS = Object.keys({
	endReason: true,
	groupBy: true,
	open: true,
	order: true,
	range: true,
	search: true,
	size: true,
	sort: true,
	status: true,
	user: true,
	workspace: true,
} satisfies Record<keyof CloudListFilters, true>) as (keyof CloudListFilters)[];

function filtersOf(filters: Partial<Record<keyof CloudListFilters, unknown>>) {
	return Object.fromEntries(
		CURSOR_FILTER_KEYS.map((key) => [key, filters[key]]),
	);
}

function readCursor<T>(
	input: Partial<CloudListFilters> & { cursor?: string },
	keyset: z.ZodType<T>,
): T | undefined {
	if (input.cursor === undefined) return undefined;
	const cursor = decodeCursor(
		input.cursor,
		z.object({ filters: z.record(z.string(), z.unknown()), keyset }),
	);
	if (
		!cursor ||
		JSON.stringify(filtersOf(cursor.filters)) !==
			JSON.stringify(filtersOf(input))
	) {
		throw cursorNotValid();
	}
	return cursor.keyset;
}

function writeCursor(input: Partial<CloudListFilters>, keyset: object): string {
	return encodeCursor({ filters: filtersOf(input), keyset });
}

/** An unlimited plan's one-off item has no reset date: its periods run monthly from the subscription's start. */
function unlimitedAnchor(startedAt: Date, now: Date): CloudBillingAnchor {
	const fromStart = cloudBillingAnchor(startedAt, startedAt);
	let index = -1;
	while (cloudBillingPeriod(fromStart, index).to <= now) index--;
	return cloudBillingAnchor(cloudBillingPeriod(fromStart, index).to, startedAt);
}

function windowFor(range: CloudRange, anchor: CloudBillingAnchor | null) {
	if (typeof range === "string") {
		const to = new Date();
		return { from: new Date(to.getTime() - PRESET_MS[range]), to };
	}
	if (!("period" in range)) return range;
	if (!anchor) {
		throw userError({
			code: "BAD_REQUEST",
			message:
				"This organization has no billing periods. Choose a time range instead.",
			i18nKey: "serverError.cloud.noBillingPeriods",
		});
	}
	const index =
		range.period === "current"
			? 0
			: cloudBillingPeriodIndex(anchor, range.period);
	if (index === null) {
		throw userError({
			code: "NOT_FOUND",
			message: `No billing period starts on ${range.period}.`,
			i18nKey: "serverError.cloud.noBillingPeriodStartsOn",
			params: { period: range.period },
		});
	}
	return cloudBillingPeriod(anchor, index);
}

export function cloudRouterWith(deps: CloudDeps) {
	async function requireUsagePages(organizationId: string) {
		if (
			!(await organizationFlagEnabled(
				deps.flags,
				FEATURE_FLAGS.CLOUD_USAGE,
				organizationId,
			))
		) {
			throw userError({
				code: "FORBIDDEN",
				message: "Cloud usage is not enabled for this organization.",
				i18nKey: "serverError.cloud.cloudUsageNotEnabled",
			});
		}
	}

	/** `gated`: the usage pages, behind the cloud usage flag; Billing reads the open period for every organization. */
	const scopedProcedure = (gated: boolean) =>
		personProcedure.use(async ({ ctx, next }) => {
			const { organizationId, isAdmin } = await requireActiveOrgRole(
				ctx,
				deps.db,
			);
			if (gated) await requireUsagePages(organizationId);
			const billing = await deps.billing(organizationId);
			const cloudUsage = billing?.cloudUsage ?? null;
			const unlimited = cloudUsage?.includedGbMinutes === null;
			// A paid plan whose own rate was not read gets no price: the list rate could be the wrong one.
			const listRated = billing?.tier === "free" || unlimited;
			const rate =
				cloudUsage?.overagePerGbHour ??
				(listRated ? await deps.listRatePerGbHour() : null);
			if (rate === null && cloudUsage && !listRated) {
				console.warn(
					`[cloud] ${organizationId} has a paid plan but no GB-hour rate; usage has no price`,
				);
			}
			const scope: CloudUsageScope = isAdmin
				? { organizationId }
				: { organizationId, userId: ctx.session.user.id };
			const startedAt = billing?.startedAt ? new Date(billing.startedAt) : null;
			const anchor = cloudUsage?.resetsAt
				? cloudBillingAnchor(new Date(cloudUsage.resetsAt), startedAt)
				: unlimited && startedAt
					? unlimitedAnchor(startedAt, new Date())
					: null;
			return next({
				ctx: { scope, isAdmin, cloudUsage, rate, anchor, unlimited },
			});
		});
	const pageProcedure = scopedProcedure(true);

	return {
		usage: {
			query: pageProcedure
				.input(cloudUsageInputSchema)
				.output(cloudUsageOutputSchema)
				.query(async ({ ctx, input }) => {
					if (input.groupBy === "user" && !ctx.isAdmin) {
						throw userError({
							code: "FORBIDDEN",
							message: "Only owners and admins can see usage by person.",
							i18nKey: "serverError.cloud.onlyAdminsSeeUsageByPerson",
						});
					}
					const sort =
						input.sort ??
						(input.groupBy === "day" || input.groupBy === "billingDay"
							? null
							: "gbHours");
					const keysetSort =
						sort === null ? "key" : sort === "gbHours" ? "gbMinutes" : sort;
					const keyset = readCursor<UsageKeyset>(
						input,
						usageKeysetSchemas[keysetSort],
					);
					const window = windowFor(input.range, ctx.anchor);
					const { nextCursor, ...result } = await queryCloudUsage(
						deps.db,
						ctx.scope,
						{
							window,
							filters: {
								workspace: input.workspace,
								user: ctx.isAdmin ? input.user : undefined,
								size: input.size,
								status:
									input.status && storedCloudWorkspaceStatuses(input.status),
								search: input.search,
							},
							groupBy: input.groupBy,
							sort:
								sort === null
									? undefined
									: { by: sort, order: input.order ?? "desc" },
							limit: input.limit,
							cursor: keyset && {
								value: keyset.sort === "key" ? "0" : keyset.value,
								key: keyset.key,
							},
							overagePerGbHour: ctx.rate,
						},
					);
					return {
						range: window,
						...result,
						nextCursor:
							nextCursor &&
							writeCursor(
								input,
								keysetSort === "key"
									? { sort: keysetSort, key: nextCursor.key }
									: {
											sort: keysetSort,
											value: nextCursor.value,
											key: nextCursor.key,
										},
							),
					};
				}),
		},

		boots: {
			list: pageProcedure
				.input(cloudBootsInputSchema)
				.output(cloudBootsOutputSchema)
				.query(async ({ ctx, input }) => {
					const keyset = readCursor(input, bootKeysetSchema);
					const window = windowFor(input.range, ctx.anchor);
					const { nextCursor, ...result } = await listCloudBoots(
						deps.db,
						ctx.scope,
						{
							window,
							filters: { workspace: input.workspace },
							endReason: input.endReason,
							open: input.open,
							limit: input.limit,
							cursor: keyset && {
								startedAt: new Date(keyset.value),
								id: keyset.key,
							},
							now: new Date(),
							overagePerGbHour: ctx.rate,
						},
					);
					return {
						range: window,
						...result,
						nextCursor:
							nextCursor &&
							writeCursor(input, {
								sort: "startedAt",
								value: nextCursor.startedAt.toISOString(),
								key: nextCursor.id,
							}),
					};
				}),
		},

		periods: {
			/** Newest first, back to the period the organization was created in. */
			list: scopedProcedure(false)
				.input(cloudPeriodsInputSchema)
				.output(cloudPeriodsOutputSchema)
				.query(async ({ ctx, input }) => {
					// Billing asks for the open period only (limit 1). Desktop 2.0.10-2.0.15 leaves the
					// usage pages on FORBIDDEN from their own longer read, so that read stays gated.
					if (input.limit > 1) {
						await requireUsagePages(ctx.scope.organizationId);
					}
					const { cloudUsage, anchor } = ctx;
					if (!cloudUsage || !anchor) {
						return {
							items: [],
							nextCursor: null,
							ratePerGbHour: ctx.rate,
							boughtPerGbHour: cloudUsage?.boughtPerGbHour ?? null,
						};
					}
					const first = input.cursor
						? cloudBillingPeriodIndex(anchor, input.cursor)
						: -1;
					if (first === null) throw cursorNotValid();
					const [organization] = await deps.db
						.select({ createdAt: organizations.createdAt })
						.from(organizations)
						.where(eq(organizations.id, ctx.scope.organizationId));
					const createdAt = organization?.createdAt ?? new Date(0);
					const periods = Array.from({ length: input.limit + 1 }, (_, i) =>
						cloudBillingPeriod(anchor, first + 1 + i),
					).filter((period) => period.to > createdAt);
					const page = await queryCloudUsageByPeriod(deps.db, ctx.scope, {
						periods: periods.slice(0, input.limit),
						overagePerGbHour: ctx.rate,
					});
					const last = page.at(-1);
					return {
						items: page.map(({ from, to, metrics }, i) => {
							const open = first === -1 && i === 0;
							return {
								id: periodId(from),
								start: from,
								end: to,
								closed: !open,
								...(!open
									? noAllowance("closed_period")
									: !ctx.isAdmin
										? noAllowance("owners_and_admins_only")
										: allowanceOf(
												// An unlimited balance counts all time; the period's own usage is its metrics.
												ctx.unlimited
													? {
															...cloudUsage,
															usedGbMinutes: metrics.gbHours * 60,
														}
													: cloudUsage,
												to,
												ctx.rate,
											)),
								metrics,
							};
						}),
						nextCursor:
							periods.length > input.limit && last ? periodId(last.from) : null,
						ratePerGbHour: ctx.rate,
						boughtPerGbHour: cloudUsage.boughtPerGbHour,
					};
				}),
		},
	} satisfies TRPCRouterRecord;
}

export const cloudRouter = cloudRouterWith({
	db,
	billing: async (organizationId) =>
		billingUsesAutumn ? organizationBilling(organizationId) : null,
	listRatePerGbHour: async () =>
		billingUsesAutumn
			? listRatePerGbHour().catch((error) => {
					console.error(
						"[cloud] catalog unavailable; usage has no price",
						error,
					);
					return null;
				})
			: null,
	flags: posthog,
});
