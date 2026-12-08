import type { PostHog } from "posthog-node";

type Flags = Pick<PostHog, "isFeatureEnabled">;

/** Fails closed: an unloaded flag or an unreachable PostHog is off. */
export async function organizationFlagEnabled(
	flags: Flags,
	flag: string,
	organizationId: string,
): Promise<boolean> {
	const enabled = await flags
		.isFeatureEnabled(flag, organizationId, {
			groups: { organization: organizationId },
			sendFeatureFlagEvents: false,
		})
		.catch(() => undefined);
	return enabled === true;
}

/** Undefined when the flag does not exist or PostHog fails. */
export async function personFlag(
	flags: Flags,
	flag: string,
	distinctId: string,
	personProperties: Record<string, string>,
): Promise<boolean | undefined> {
	return flags
		.isFeatureEnabled(flag, distinctId, {
			personProperties,
			sendFeatureFlagEvents: false,
		})
		.catch(() => undefined);
}
