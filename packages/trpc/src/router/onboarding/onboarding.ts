import { organizationBilling } from "@superset/auth/billing";
import { PRO_ONBOARDING_STEPS } from "@superset/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod";

import { posthog } from "../../lib/analytics";
import { personProcedure } from "../../trpc";
import {
	CLOUD_ONBOARDING_ELIGIBLE,
	ELIGIBLE_STEP,
	hasCloudWorkspace,
	hasRecordedStep,
	ONBOARDING_REQUIREMENT_MET,
	proRequirements,
	REQUIREMENTS_VERSION,
	recordRequirementMet,
} from "../analytics/onboarding-how";
import { firstRouterAccountAt } from "../analytics/router-accounts";

type RecordedStep = Parameters<typeof recordRequirementMet>[2];

async function firstTime(
	userId: string,
	organizationId: string,
	step: RecordedStep,
	completedAt: Date,
): Promise<boolean> {
	try {
		return await recordRequirementMet(
			userId,
			organizationId,
			step,
			completedAt,
		);
	} catch (error) {
		console.error("[onboarding] could not record a step", error);
		return false;
	}
}

interface Eligibility {
	/** The organization has cloud and the person has no cloud workspace yet. */
	eligible: boolean;
	planTier: string;
	autumnPlanId: string | null;
}

async function cloudOnboardingEligibility(
	userId: string,
	organizationId: string,
): Promise<Eligibility> {
	const [billing, hasWorkspace] = await Promise.all([
		organizationBilling(organizationId),
		hasCloudWorkspace(userId, organizationId),
	]);
	return {
		eligible: billing.cloudAccess && !hasWorkspace,
		planTier: billing.planTier,
		autumnPlanId: billing.autumnPlanId,
	};
}

async function wasEligible(
	userId: string,
	organizationId: string,
): Promise<boolean> {
	try {
		return await hasRecordedStep(userId, organizationId, ELIGIBLE_STEP);
	} catch (error) {
		console.error("[onboarding] could not read the eligible record", error);
		return false;
	}
}

export const onboardingRouter = {
	/**
	 * Which pro onboarding steps the person has met in the active organization,
	 * and whether they should see it: the organization has cloud and they have
	 * no cloud workspace yet. The steps are null when they are not eligible.
	 * Unless the client turned telemetry off, it also sends, once each:
	 * `cloud_onboarding_eligible` when they first are eligible, and from then
	 * on `onboarding_requirement_met` per met step.
	 */
	requirements: personProcedure
		.input(
			z
				.object({ via: z.enum(["onboarding", "product"]).optional() })
				.optional(),
		)
		.query(async ({ ctx, input }) => {
			const organizationId = ctx.activeOrganizationId;
			if (!organizationId) return null;
			const userId = ctx.session.user.id;
			const telemetryOn = !ctx.client?.telemetryOff;

			const [eligibility, recordedEligible] = await Promise.all([
				cloudOnboardingEligibility(userId, organizationId).catch((error) => {
					console.error("[onboarding] could not check eligibility", error);
					return null;
				}),
				telemetryOn ? wasEligible(userId, organizationId) : false,
			]);
			const eligibleNow = eligibility?.eligible ?? false;
			const eligible = eligibility ? eligibleNow : null;
			// Steps still count after the first cloud workspace, which often comes with the environment.
			const tracked = telemetryOn && (eligibleNow || recordedEligible);
			if (eligible === false && !tracked) {
				return { github: null, environment: null, agent: null, eligible };
			}

			const requirements = await proRequirements(userId, organizationId, () =>
				firstRouterAccountAt(ctx.headers, organizationId),
			);
			if (!requirements) return null;

			if (tracked) {
				const now = new Date();
				const common = {
					flow: "pro",
					source: "api",
					plan: eligibility?.planTier ?? null,
					active_organization_id: organizationId,
				};
				const groups = { organization: organizationId };

				if (
					eligibility &&
					eligibleNow &&
					(await firstTime(userId, organizationId, ELIGIBLE_STEP, now))
				) {
					posthog.capture({
						distinctId: userId,
						event: CLOUD_ONBOARDING_ELIGIBLE,
						// Before the step events of this call, so a funnel sees it first.
						timestamp: new Date(now.getTime() - 1000),
						properties: {
							...common,
							plan_tier: eligibility.planTier,
							autumn_plan_id: eligibility.autumnPlanId,
							steps_met: PRO_ONBOARDING_STEPS.filter(
								(step) => requirements[step] !== null,
							),
						},
						groups,
					});
				}

				if (eligibility) {
					posthog.groupIdentify({
						groupType: "organization",
						groupKey: organizationId,
						properties: {
							plan_tier: eligibility.planTier,
							autumn_plan_id: eligibility.autumnPlanId,
						},
					});
				}
				await Promise.all(
					PRO_ONBOARDING_STEPS.map(async (step) => {
						const met = requirements[step];
						if (!met) return;
						if (
							!(await firstTime(userId, organizationId, step, met.completedAt))
						)
							return;
						posthog.capture({
							distinctId: userId,
							event: ONBOARDING_REQUIREMENT_MET,
							timestamp: now,
							properties: {
								...common,
								step,
								how: met.how,
								via: input?.via ?? "product",
								requirements_version: REQUIREMENTS_VERSION,
								completed_at: met.completedAt.toISOString(),
							},
							groups,
						});
					}),
				);
			}

			return {
				github: requirements.github !== null,
				environment: requirements.environment !== null,
				agent: requirements.agent !== null,
				eligible,
			};
		}),
} satisfies TRPCRouterRecord;
