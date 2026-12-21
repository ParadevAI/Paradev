import { replayTargetingProperties } from "@superset/shared/posthog-person";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSession } from "@/lib/auth/client";
import { posthog, registerSuperProperties } from "@/lib/posthog";
import { apiClient } from "@/lib/trpc/client";
import { userSettingsQuery } from "@/screens/(authenticated)/hooks/useAcpChatEnabled";

export function PostHogUserIdentifier() {
	const { data: session } = useSession();
	/** Who PostHog currently thinks this is, so neither call repeats itself. */
	const identifiedUserId = useRef<string | null>(null);
	const userId = session?.user?.id;
	const organizationId = session?.session.activeOrganizationId ?? null;
	const { data: settings } = useQuery(userSettingsQuery(userId));
	const experimentalChat = settings?.experimentalChat;
	const { data: activePlan } = useQuery({
		queryKey: ["cloud", "billing", "activePlan", organizationId],
		queryFn: () => apiClient.billing.activePlan.query(),
		enabled: Boolean(userId && organizationId),
		staleTime: 30_000,
	});
	const planTier =
		activePlan?.organizationId === organizationId
			? activePlan.planTier
			: undefined;
	const onboarded = Boolean(session?.user?.onboardedAt);

	useEffect(() => {
		const user = session?.user;
		if (user) {
			if (identifiedUserId.current === user.id) return;
			identifiedUserId.current = user.id;
			const targeting = replayTargetingProperties({
				onboarded: Boolean(user.onboardedAt),
			});
			posthog.setPersonPropertiesForFlags(targeting, false);
			posthog.identify(user.id, {
				email: user.email,
				name: user.name,
				...targeting,
			});
			return;
		}
		// `session === null` is the steady state of a signed-out app, not an
		// event: resetting on it minted a fresh anonymous id every launch, and
		// `reset()` drops the registered properties along with the id.
		if (session === null && identifiedUserId.current !== null) {
			identifiedUserId.current = null;
			posthog.reset();
			registerSuperProperties();
		}
	}, [session]);

	useEffect(() => {
		if (!userId) return;
		const targeting = replayTargetingProperties({ onboarded, planTier });
		posthog.setPersonProperties(targeting);
		posthog.setPersonPropertiesForFlags(targeting);
	}, [userId, onboarded, planTier]);

	useEffect(() => {
		if (!userId || experimentalChat === undefined) return;
		posthog.setPersonProperties({ experimental_chat: experimentalChat });
	}, [userId, experimentalChat]);

	return null;
}
