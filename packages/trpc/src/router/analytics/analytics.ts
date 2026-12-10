import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod";

import { posthog } from "../../lib/analytics";
import { personProcedure } from "../../trpc";
import { ONBOARDING_REQUIREMENT_MET, onboardingHow } from "./onboarding-how";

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
			const how =
				input.event === ONBOARDING_REQUIREMENT_MET && ctx.activeOrganizationId
					? await onboardingHow(
							ctx.session.user.id,
							ctx.activeOrganizationId,
							input.properties?.step,
						).catch(() => null)
					: null;
			posthog.capture({
				distinctId: ctx.session.user.id,
				event: input.event,
				properties: {
					...(input.properties ?? {}),
					...(how ? { how } : {}),
					source: input.source,
					plan: augmented.plan ?? null,
					active_organization_id: ctx.activeOrganizationId,
				},
				groups: ctx.activeOrganizationId
					? { organization: ctx.activeOrganizationId }
					: undefined,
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
