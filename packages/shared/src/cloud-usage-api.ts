import { z } from "zod";
import {
	ALLOWANCE_UNAVAILABLE_FIELDS,
	ALLOWANCE_UNAVAILABLE_REASONS,
	machineSizeSchema,
} from "./billing";
import {
	cloudWorkspaceBootEndReasonEnum,
	cloudWorkspaceFailureReasonEnum,
	cloudWorkspaceStatusEnum,
} from "./cloud-workspace-status";

/** The cloud router's outputs. The router validates against these and packages/ui reads its types from them. */
export const windowSchema = z.object({
	from: z.date(),
	to: z.date(),
});

const userRefSchema = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	image: z.string().nullable(),
});

export const metricsSchema = z.object({
	workspaces: z.number(),
	boots: z.number(),
	failedBoots: z.number(),
	hours: z.number(),
	gbHours: z.number(),
	usageUsd: z.number().nullable(),
});

/** The zone of a billing day, `groupBy: "billingDay"`: Vercel bills by the Pacific day. */
export const BILLING_TIME_ZONE = "America/Los_Angeles";

/** Usage metrics as `usage.query` returns them: `workspaces` is null when grouped by `billingDay`, whose daily rollup has no workspace. */
const usageMetricsSchema = metricsSchema.extend({
	workspaces: z.number().nullable(),
});

export const cloudUsageOutputSchema = z.object({
	range: windowSchema,
	items: z.array(
		usageMetricsSchema.extend({
			key: z.string().nullable(),
			label: z.string().nullable(),
			/** Grouped by user only: the person's usage on each UTC day that has any. */
			days: z
				.array(
					z.object({
						day: z.iso.date(),
						gbHours: z.number(),
						usageUsd: z.number().nullable(),
					}),
				)
				.optional(),
			ref: z
				.union([
					z.object({
						id: z.string(),
						name: z.string(),
						status: cloudWorkspaceStatusEnum,
						deleted: z.boolean(),
						size: machineSizeSchema,
						owner: userRefSchema.nullable(),
						failure: z
							.object({ reason: cloudWorkspaceFailureReasonEnum, at: z.date() })
							.nullable(),
						lastBoot: z
							.object({
								endReason: cloudWorkspaceBootEndReasonEnum.nullable(),
								stoppedAt: z.date().nullable(),
							})
							.nullable(),
					}),
					userRefSchema,
				])
				.nullable(),
		}),
	),
	total: usageMetricsSchema,
	/**
	 * Rows across every page; 0 with no groupBy. Grouped by workspace it counts the one row of usage
	 * with no workspace (key null), which `total.workspaces` does not.
	 */
	rowCount: z.number(),
	nextCursor: z.string().nullable(),
});

export const cloudBootsOutputSchema = z.object({
	range: windowSchema,
	items: z.array(
		z.object({
			id: z.string(),
			sessionId: z.string().nullable(),
			workspace: z.object({ id: z.string(), name: z.string() }).nullable(),
			user: userRefSchema.nullable(),
			startedAt: z.date(),
			stoppedAt: z.date().nullable(),
			minutes: z.number(),
			size: machineSizeSchema.nullable(),
			memoryGb: z.number(),
			vcpus: z.number(),
			endReason: cloudWorkspaceBootEndReasonEnum.nullable(),
			gbHours: z.number(),
			usageUsd: z.number().nullable(),
		}),
	),
	nextCursor: z.string().nullable(),
});

/** A value the page shows that billing does not hold for this period, and why. */
const periodUnavailableSchema = z.object({
	field: z.enum(["allowance", ...ALLOWANCE_UNAVAILABLE_FIELDS]),
	reason: z.enum([
		"closed_period",
		"owners_and_admins_only",
		...ALLOWANCE_UNAVAILABLE_REASONS,
	]),
});

export type CloudPeriodUnavailable = z.infer<typeof periodUnavailableSchema>;

/** Null when there is none of it. */
const creditLineSchema = z
	.object({
		usedGbHours: z.number(),
		totalGbHours: z.number(),
		usedUsd: z.number().nullable(),
		totalUsd: z.number().nullable(),
	})
	.nullable();

export const cloudPeriodsOutputSchema = z.object({
	items: z.array(
		z.object({
			id: z.iso.date(),
			start: z.date(),
			end: z.date(),
			closed: z.boolean(),
			/**
			 * Deprecated: the dollar fields `usedUsd`, `includedUsd`, `overageUsd`, `bought.usedUsd`,
			 * `bought.totalUsd`, `freeCredits.usedUsd`, `freeCredits.totalUsd` and `extraUsageLimit.usd`.
			 * Desktop 2.0.10 reads all eight; remove them together once the desktop floor is past it.
			 * Price with `ratePerGbHour`.
			 */
			allowance: z
				.object({
					includedGbHours: z.number().nullable(),
					usedGbHours: z.number(),
					overageGbHours: z.number(),
					prepaidRemainingGbHours: z.number(),
					resetsAt: z.date(),
					usedUsd: z.number().nullable(),
					includedUsd: z.number().nullable(),
					overageUsd: z.number().nullable(),
					seats: z.number().nullable(),
					bought: creditLineSchema,
					freeCredits: creditLineSchema,
					/** Null with no cap, or with an `unavailable` entry when the cap is not known. */
					extraUsageLimit: z
						.object({ gbHours: z.number(), usd: z.number().nullable() })
						.nullable(),
					/** True at the cap: nothing left with overage off, or the absolute cap used up. */
					limitReached: z.boolean().nullable(),
				})
				.nullable(),
			unavailable: z.array(periodUnavailableSchema),
			metrics: metricsSchema,
		}),
	),
	nextCursor: z.iso.date().nullable(),
	/** The organization's price of one GB-hour; null when it is not known, and then no amount has a price. */
	ratePerGbHour: z.number().nullable(),
	/** What the organization paid for one GB-hour of the credit it bought; null with none bought. */
	boughtPerGbHour: z.number().nullable(),
	/** The plan gives unlimited GB-minutes: Autumn allows no price on it, so no amount has a price. */
	unlimited: z.boolean(),
});

/** `billing.cloudUsage`'s `creditsUsd`: the credit section's amounts, priced on the server. */
export const creditsUsdSchema = z
	.object({
		boughtRemainingUsd: z
			.number()
			.nullable()
			.describe(
				"Bought credits left, at the price they were bought for. Excludes the plan allowance and free credits. Null when the balance read has no bought credits field.",
			),
		purchasePresetsUsd: z
			.array(z.number())
			.describe("What each preset amount in the Buy credits dialog charges."),
		purchaseMinUsd: z.number().describe("What the smallest purchase charges."),
		purchaseMaxUsd: z.number().describe("What the largest purchase charges."),
		autoTopup: z
			.object({
				enabled: z.boolean(),
				thresholdUsd: z
					.number()
					.describe(
						"Autumn tops up when the whole remaining balance, plan allowance and bought credits together, falls below this, at the pack price.",
					),
				amountUsd: z.number().describe("What each top-up charges."),
			})
			.nullable()
			.describe("Null when auto top-up was never set."),
	})
	.nullable()
	.describe("Null when the plan sells no credits.");

export type CreditsUsd = z.infer<typeof creditsUsdSchema>;

/** `billing.creditQuote`: a typed dollar amount, as the server will use it. */
export const creditQuoteSchema = z
	.object({
		purchaseUsd: z
			.number()
			.nullable()
			.describe(
				"What buying this amount charges: whole pack units, never more than the amount. Null outside the purchase minimum and maximum.",
			),
		topupThresholdUsd: z
			.number()
			.nullable()
			.describe(
				"The auto top-up threshold this amount sets: whole GB-hours, never more than the amount. Null outside the threshold range.",
			),
	})
	.nullable()
	.describe("Null when the plan sells no credits.");

export type CreditQuote = z.infer<typeof creditQuoteSchema>;
