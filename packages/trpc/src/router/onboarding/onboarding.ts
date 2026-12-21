import { organizationBilling, planTierOfBilling } from "@superset/auth/billing";
import {
	PRO_ONBOARDING_STEPS,
	type ProOnboardingStep,
} from "@superset/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { waitUntil } from "@vercel/functions";
import { z } from "zod";

import { posthog } from "../../lib/analytics";
import { type ApiClientInfo, personProcedure } from "../../trpc";
import {
	CLOUD_ONBOARDING_ELIGIBLE,
	ELIGIBLE_STEP,
	firstCloudWorkspaceAt,
	type MetRequirement,
	ONBOARDING_REQUIREMENT_MET,
	proRequirements,
	REQUIREMENTS_VERSION,
	recordRequirementMet,
} from "../analytics/onboarding-how";
import { firstRouterAccountAt } from "../analytics/router-accounts";

/** The conversion window of the setup funnel in PostHog. */
const FUNNEL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

type ProRequirements = NonNullable<Awaited<ReturnType<typeof proRequirements>>>;

async function stepFirstTime(
	userId: string,
	organizationId: string,
	step: ProOnboardingStep,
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
	/** Eligible, or their first cloud workspace is still inside the funnel window. */
	inFunnel: boolean;
	planTier: string;
	autumnPlanId: string | null;
}

async function cloudOnboardingEligibility(
	userId: string,
	organizationId: string,
	now: Date,
): Promise<Eligibility> {
	const [billing, firstWorkspaceAt] = await Promise.all([
		organizationBilling(organizationId),
		firstCloudWorkspaceAt(userId, organizationId),
	]);
	const eligible = billing.cloudAccess && firstWorkspaceAt === null;
	return {
		eligible,
		inFunnel:
			eligible ||
			(firstWorkspaceAt !== null &&
				now.getTime() - firstWorkspaceAt.getTime() < FUNNEL_WINDOW_MS),
		planTier: planTierOfBilling(billing),
		autumnPlanId: billing.autumnPlanId,
	};
}

async function sendFunnelEvents({
	userId,
	organizationId,
	eligibility,
	requirements,
	via,
	client,
	now,
}: {
	userId: string;
	organizationId: string;
	eligibility: Eligibility;
	requirements: ProRequirements;
	via: "onboarding" | "product";
	client: ApiClientInfo | null;
	now: Date;
}): Promise<void> {
	// Throws when it cannot be recorded, so no step is sent before the start of the funnel.
	const eligibleAt = new Date();
	const eligibleFirstTime =
		eligibility.eligible &&
		(await recordRequirementMet(userId, organizationId, ELIGIBLE_STEP, now));
	const stepsFirstTime = (
		await Promise.all(
			PRO_ONBOARDING_STEPS.map(async (step) => {
				const met = requirements[step];
				if (!met) return null;
				return (await stepFirstTime(
					userId,
					organizationId,
					step,
					met.completedAt,
				))
					? { step, met }
					: null;
			}),
		)
	).filter(
		(sent): sent is { step: ProOnboardingStep; met: MetRequirement } =>
			sent !== null,
	);
	if (!eligibleFirstTime && stepsFirstTime.length === 0) return;
	// After the claims: a concurrent call that recorded `eligible` stamped it before this.
	const stepsAt = new Date();

	const common = {
		flow: "pro",
		source: "api",
		app_name: client?.product ?? "web",
		app_version: client?.version ?? null,
		plan: eligibility.planTier,
		active_organization_id: organizationId,
	};
	const groups = { organization: organizationId };

	posthog.groupIdentify({
		groupType: "organization",
		groupKey: organizationId,
		properties: {
			plan_tier: eligibility.planTier,
			autumn_plan_id: eligibility.autumnPlanId,
		},
	});
	if (eligibleFirstTime) {
		posthog.capture({
			distinctId: userId,
			event: CLOUD_ONBOARDING_ELIGIBLE,
			// Before any step event, so a funnel sees it first.
			timestamp: new Date(eligibleAt.getTime() - 1000),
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
	for (const { step, met } of stepsFirstTime) {
		posthog.capture({
			distinctId: userId,
			event: ONBOARDING_REQUIREMENT_MET,
			timestamp: stepsAt,
			properties: {
				...common,
				step,
				how: met.how,
				via,
				requirements_version: REQUIREMENTS_VERSION,
				completed_at: met.completedAt.toISOString(),
			},
			groups,
		});
	}
	waitUntil(posthog.flush().catch(() => {}));
}

export const onboardingRouter = {
	/**
	 * Which pro onboarding steps the person has met in the active organization,
	 * and whether they should see it: the organization has cloud and they have
	 * no cloud workspace yet. The steps are null when they are not in the funnel.
	 * Unless the client turned telemetry off, it also sends, once each:
	 * `cloud_onboarding_eligible` when they first are eligible, and
	 * `onboarding_requirement_met` per met step while they are in the funnel.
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
			const now = new Date();

			const eligibility = await cloudOnboardingEligibility(
				userId,
				organizationId,
				now,
			).catch((error) => {
				console.error("[onboarding] could not check eligibility", error);
				return null;
			});
			const eligible = eligibility ? eligibility.eligible : null;
			// Steps still count after the first cloud workspace, which often comes with the environment.
			const tracked =
				!ctx.client?.telemetryOff && eligibility?.inFunnel === true;
			if (eligible === false && !tracked) {
				return { github: null, environment: null, agent: null, eligible };
			}

			const requirements = await proRequirements(userId, organizationId, () =>
				firstRouterAccountAt(ctx.headers, organizationId),
			);
			if (!requirements) return null;

			if (tracked && eligibility) {
				await sendFunnelEvents({
					userId,
					organizationId,
					eligibility,
					requirements,
					via: input?.via ?? "product",
					client: ctx.client,
					now,
				}).catch((error) => {
					console.error("[onboarding] could not send funnel events", error);
				});
			}

			return {
				github: requirements.github !== null,
				environment: requirements.environment !== null,
				agent: requirements.agent !== null,
				eligible,
			};
		}),
} satisfies TRPCRouterRecord;
