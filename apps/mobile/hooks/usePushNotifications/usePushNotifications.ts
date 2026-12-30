import { useLingui } from "@lingui/react/macro";
import { isAgentAttentionPushData } from "@superset/shared/agent-attention";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useQueryClient } from "@tanstack/react-query";
import { getLocales } from "expo-localization";
import { usePathname, useRouter } from "expo-router";
import { useFeatureFlagEnabled } from "posthog-react-native";
import { useEffect, useEffectEvent, useMemo, useRef } from "react";
import { Alert, AppState } from "react-native";
import { authClient, useSession } from "@/lib/auth/client";
import { posthog } from "@/lib/posthog";
import { notifications, pushDevice, usePushPreferencesStore } from "@/lib/push";
import {
	applyUiDirective,
	type DirectiveRouter,
} from "@/lib/voice/applyUiDirective/applyUiDirective";
import { useOrganizations } from "@/screens/(authenticated)/hooks/useOrganizations";
import {
	savedTab,
	useLastSessionTabStore,
} from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { usePinnedWorkspacesStore } from "@/screens/(authenticated)/stores/pinnedWorkspacesStore";
import {
	type CloudWorkspaceRow,
	getCloudWorkspacesQueryKey,
} from "../useCloudWorkspaces";
import { useNotificationsAllowed } from "../useNotificationsAllowed";
import { leftWorkingAgent } from "./utils/leftWorkingAgent";

const MAX_FOLLOWED_WORKSPACES = 200;

const activeOrganizationId = () =>
	authClient.$store.atoms.session.get().data?.session.activeOrganizationId;

/**
 * Pushes from the agents of cloud workspaces: keeps this phone registered,
 * asks once at a moment the answer matters, and opens the session a tapped
 * push is about.
 */
export function usePushNotifications(): void {
	const { t } = useLingui();
	const router = useRouter();
	const pathname = usePathname();
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const { switchOrganization } = useOrganizations();
	const userId = session?.user.id;
	const sessionId = session?.session.id;
	const enabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.MOBILE_PUSH_NOTIFICATIONS, false) &&
		notifications.supported;
	const wanted = usePushPreferencesStore((state) => state.wanted);
	const { data: allowed } = useNotificationsAllowed({ enabled });
	const hasHydrated = usePushPreferencesStore((state) => state.hasHydrated);
	const pinnedAt = usePinnedWorkspacesStore((state) => state.pinnedAt);
	const followedWorkspaceIds = useMemo(
		() =>
			Object.entries(pinnedAt)
				.sort(([, a], [, b]) => b - a)
				.slice(0, MAX_FOLLOWED_WORKSPACES)
				.map(([id]) => id),
		[pinnedAt],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the sync reads `wanted` and `allowed` itself, and a change of either must start one.
	useEffect(() => {
		if (!enabled || !hasHydrated || !userId || !sessionId) return;
		const sync = () =>
			void pushDevice
				.sync({
					userId,
					sessionId,
					locale: getLocales()[0]?.languageTag ?? "en",
					followedWorkspaceIds,
				})
				.catch((error) => {
					console.warn("[push] could not update this phone:", error);
				});
		sync();
		const stopTokens = notifications.onTokenChange(sync);
		const appState = AppState.addEventListener("change", (status) => {
			if (status === "active") sync();
		});
		return () => {
			stopTokens();
			appState.remove();
		};
	}, [
		enabled,
		hasHydrated,
		userId,
		sessionId,
		wanted,
		allowed,
		followedWorkspaceIds,
	]);

	const isOnScreen = useEffectEvent((data: unknown) => {
		if (!isAgentAttentionPushData(data)) return false;
		return (
			pathname === `/workspace/${data.workspaceId}` &&
			savedTab(useLastSessionTabStore.getState(), data.workspaceId)
				?.terminalId === data.terminalId
		);
	});
	const openTapped = useEffectEvent(async (data: unknown) => {
		if (!isAgentAttentionPushData(data)) return;
		const { organizationId, workspaceId, terminalId } = data;
		let from = pathname;
		if (organizationId !== activeOrganizationId()) {
			await switchOrganization(organizationId);
			if (organizationId !== activeOrganizationId()) return;
			from = "/";
		}
		applyUiDirective(
			{ navigate: { screen: "workspace", workspaceId, terminalId } },
			{ router: router as DirectiveRouter, pathname: from },
		);
	});
	useEffect(() => {
		notifications.setForegroundFilter((data) => !isOnScreen(data));
		return notifications.onTap((data) => void openTapped(data));
	}, []);

	const ask = useEffectEvent(() => {
		const { setWanted } = usePushPreferencesStore.getState();
		const answer = (accepted: boolean) => {
			setWanted(accepted);
			posthog.capture("push_notifications_toggled", {
				enabled: accepted,
				surface: "prompt",
			});
		};
		Alert.alert(
			t({ message: "Get notified when your agent needs you?" }),
			t({
				message:
					"Paradev can send a notification when an agent in a cloud workspace finishes, fails, or needs your answer.",
			}),
			[
				{
					text: t({ message: "Not now" }),
					style: "cancel",
					onPress: () => answer(false),
				},
				{
					text: t({ message: "Turn on" }),
					onPress: () =>
						void notifications.askPermission().then(answer, (error) => {
							console.warn("[push] could not ask for permission:", error);
						}),
				},
			],
		);
	});
	const lastPathname = useRef(pathname);
	useEffect(() => {
		const from = lastPathname.current;
		lastPathname.current = pathname;
		if (!enabled || !hasHydrated || wanted !== null || !userId) return;
		const rows =
			queryClient.getQueryData<CloudWorkspaceRow[]>(
				getCloudWorkspacesQueryKey(activeOrganizationId() ?? null),
			) ?? [];
		if (leftWorkingAgent({ from, to: pathname, rows, userId })) ask();
	}, [pathname, enabled, hasHydrated, wanted, userId, queryClient]);
}
