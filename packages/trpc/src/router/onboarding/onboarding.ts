import { PRO_ONBOARDING_STEPS } from "@superset/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod";

import { posthog } from "../../lib/analytics";
import { personProcedure } from "../../trpc";
import {
	ONBOARDING_REQUIREMENT_MET,
	proRequirements,
	REQUIREMENTS_VERSION,
	recordRequirementMet,
} from "../analytics/onboarding-how";
import { firstRouterAccountAt } from "../analytics/router-accounts";

export const onboardingRouter = {
	/**
	 * Which pro onboarding steps the person has met in the active organization.
	 * Also sends `onboarding_requirement_met` the first time each step is seen
	 * met, unless the client turned telemetry off.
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
			const requirements = await proRequirements(userId, organizationId, () =>
				firstRouterAccountAt(ctx.headers, organizationId),
			);
			if (!requirements) return null;

			if (!ctx.client?.telemetryOff) {
				const plan =
					(ctx.session.session as { plan?: string | null }).plan ?? null;
				await Promise.all(
					PRO_ONBOARDING_STEPS.map(async (step) => {
						const met = requirements[step];
						if (!met) return;
						const first = await recordRequirementMet(
							userId,
							organizationId,
							step,
							met.completedAt,
						).catch((error) => {
							console.error(
								"[onboarding] could not record a met requirement",
								error,
							);
							return false;
						});
						if (!first) return;
						posthog.capture({
							distinctId: userId,
							event: ONBOARDING_REQUIREMENT_MET,
							properties: {
								flow: "pro",
								step,
								how: met.how,
								via: input?.via ?? "product",
								requirements_version: REQUIREMENTS_VERSION,
								completed_at: met.completedAt.toISOString(),
								source: "api",
								plan,
								active_organization_id: organizationId,
							},
							groups: { organization: organizationId },
						});
					}),
				);
			}

			return {
				github: requirements.github !== null,
				environment: requirements.environment !== null,
				agent: requirements.agent !== null,
			};
		}),
} satisfies TRPCRouterRecord;
