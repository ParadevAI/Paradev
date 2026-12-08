import type { PostHog } from "posthog-node";

type Flags = Pick<PostHog, "isFeatureEnabled">;

/**
 * Fails closed: an unloaded flag or an unreachable PostHog is off. With person
 * properties the flag is read for them alone, without the organization group.
 */
export async function organizationFlagEnabled(
	flags: Flags,
	flag: string,
	organizationId: string,
	personProperties?: Record<string, string>,
): Promise<boolean> {
	const enabled = await flags
		.isFeatureEnabled(flag, organizationId, {
			...(personProperties
				? { personProperties }
				: { groups: { organization: organizationId } }),
			sendFeatureFlagEvents: false,
		})
		.catch(() => undefined);
	return enabled === true;
}
