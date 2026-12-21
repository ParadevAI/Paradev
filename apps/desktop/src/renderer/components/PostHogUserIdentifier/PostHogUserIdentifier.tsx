import { replayTargetingProperties } from "@superset/shared/posthog-person";
import { useEffect } from "react";
import { ACTIVE_ORG_ID_KEY } from "renderer/hooks/useSignOut";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { postHogIdentity } from "renderer/lib/posthog-identity";

export function PostHogUserIdentifier() {
	const { data: session } = authClient.useSession();
	const user = session?.user;
	const activeOrganizationId = session?.session?.activeOrganizationId;
	const { mutate: setUserId } = electronTrpc.analytics.setUserId.useMutation();
	const { data: settings } = cloudTrpc.userSettings.get.useQuery(undefined, {
		enabled: !!user,
	});
	const experimentalChat = settings?.experimentalChat;

	useEffect(() => {
		if (!user) return;
		const createdAt = user.createdAt
			? new Date(user.createdAt).toISOString()
			: undefined;
		const targeting = replayTargetingProperties({
			onboarded: Boolean(user.onboardedAt),
		});
		postHogIdentity.identifyUser(
			user.id,
			{
				email: user.email,
				name: user.name,
				desktop_version: window.App.appVersion,
				surface: "v2",
				...(createdAt ? { created_at: createdAt } : {}),
				...targeting,
			},
			// Included in flag evaluation requests so release conditions can
			// target account age immediately, without waiting for ingestion.
			{ ...(createdAt ? { created_at: createdAt } : {}), ...targeting },
		);
		setUserId({ userId: user.id });
	}, [user, setUserId]);

	useEffect(() => {
		if (!user || experimentalChat === undefined) return;
		postHogIdentity.setPeople({ experimental_chat: experimentalChat });
	}, [user, experimentalChat]);

	useEffect(() => {
		if (session === undefined) return;

		if (activeOrganizationId) {
			localStorage.setItem(ACTIVE_ORG_ID_KEY, activeOrganizationId);
		} else {
			localStorage.removeItem(ACTIVE_ORG_ID_KEY);
		}
	}, [session, activeOrganizationId]);

	return null;
}
