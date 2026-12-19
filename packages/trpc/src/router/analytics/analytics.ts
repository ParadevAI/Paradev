import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod";

import { posthog } from "../../lib/analytics";
import { personProcedure } from "../../trpc";
import { ONBOARDING_REQUIREMENT_MET } from "./onboarding-how";

// Released desktops still send these; onboarding.requirements sends them now.
const SENT_BY_THE_API = new Set([ONBOARDING_REQUIREMENT_MET]);

export const analyticsRouter = {
	captureEvent: personProcedure
		.input(
			z.object({
				source: z.string().min(1).max(50),
				event: z.string().min(1).max(200),
				properties: z.record(z.string(), z.unknown()).optional(),
			}),
		)
		.mutation(({ ctx, input }) => {
			if (SENT_BY_THE_API.has(input.event)) return { ok: true };
			const augmented = ctx.session.session as typeof ctx.session.session & {
				plan?: string | null;
			};
			const organizationId = ctx.activeOrganizationId;
			posthog.capture({
				distinctId: ctx.session.user.id,
				event: input.event,
				properties: {
					...(input.properties ?? {}),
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
