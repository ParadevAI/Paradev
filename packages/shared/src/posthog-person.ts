export type ReplayTargetingProperties = {
	onboarded?: true;
	plan_tier?: string;
};

/**
 * Replay targets people who have not onboarded as "`onboarded` is not set", so
 * anonymous visitors match too. That is why `onboarded` is never sent as false.
 */
export function replayTargetingProperties({
	onboarded,
	planTier,
}: {
	onboarded: boolean;
	planTier?: string | null;
}): ReplayTargetingProperties {
	return {
		...(onboarded ? { onboarded: true as const } : {}),
		...(planTier ? { plan_tier: planTier } : {}),
	};
}
