import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod";

import { posthog } from "../../lib/analytics";
import { personProcedure } from "../../trpc";
import {
	isProOnboardingStep,
	metRequirement,
	ONBOARDING_REQUIREMENT_MET,
	type OnboardingHow,
	recordRequirementMet,
} from "./onboarding-how";
import { firstRouterAccountAt } from "./router-accounts";

export const analyticsRouter = {
	captureEvent: personProcedure
		.input(
			z.object({
				source: z.string().min(1).max(50),
				event: z.string().min(1).max(200),
				properties: z.record(z.string(), z.unknown()).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const augmented = ctx.session.session as typeof ctx.session.session & {
				plan?: string | null;
			};
			const userId = ctx.session.user.id;
			const organizationId = ctx.activeOrganizationId;
			const step = input.properties?.step;
			let how: OnboardingHow | null = null;
			if (
				input.event === ONBOARDING_REQUIREMENT_MET &&
				organizationId &&
				isProOnboardingStep(step)
			) {
				const met = await metRequirement(userId, organizationId, step, () =>
					firstRouterAccountAt(ctx.headers, organizationId),
				).catch(() => null);
				if (met) {
					const first = await recordRequirementMet(
						userId,
						organizationId,
						step,
						met.completedAt,
					).catch(() => true);
					if (!first) return { ok: true };
					how = met.how;
				}
			}
			posthog.capture({
				distinctId: userId,
				event: input.event,
				properties: {
					...(input.properties ?? {}),
					...(how ? { how } : {}),
					source: input.source,
					plan: augmented.plan ?? null,
					active_organization_id: organizationId,
				},
				groups: organizationId ? { organization: organizationId } : undefined,
			});
			return { ok: true };
		}),

	// Server-side feature-flag payload lookup for the authenticated user. Lets
	// clients without a PostHog SDK (e.g. the CLI binary) evaluate flags
	// without us baking the PostHog project key into their build. Returns
	// `null` when the flag is off or has no payload configured.
	featureFlagPayload: personProcedure
		.input(z.object({ key: z.string().min(1).max(100) }))
		.query(async ({ ctx, input }) => {
			try {
				const payload = await posthog.getFeatureFlagPayload(
					input.key,
					ctx.session.user.id,
				);
				return payload ?? null;
			} catch {
				return null;
			}
		}),
} satisfies TRPCRouterRecord;
