import Ionicons from "@expo/vector-icons/Ionicons";
import { useLingui } from "@lingui/react/macro";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useMutation } from "@tanstack/react-query";
import { useFeatureFlagEnabled } from "posthog-react-native";
import { Alert, Linking, Switch } from "react-native";
import { useNotificationsAllowed } from "@/hooks/useNotificationsAllowed";
import { useTheme } from "@/hooks/useTheme";
import { posthog } from "@/lib/posthog";
import { notifications, usePushPreferencesStore } from "@/lib/push";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { SettingsSection } from "../SettingsSection";

export function NotificationsSection() {
	const { t } = useLingui();
	const theme = useTheme();
	const enabled = useFeatureFlagEnabled(
		FEATURE_FLAGS.MOBILE_PUSH_NOTIFICATIONS,
		false,
	);
	const wanted = usePushPreferencesStore((state) => state.wanted);
	const setWanted = usePushPreferencesStore((state) => state.setWanted);
	const permission = useNotificationsAllowed({ enabled });
	const toggle = useMutation({
		networkMode: "always",
		mutationFn: async (on: boolean) => {
			const allowed = on && (await notifications.askPermission());
			setWanted(on);
			posthog.capture("push_notifications_toggled", {
				enabled: on,
				surface: "settings",
			});
			if (!on) return;
			await permission.refetch();
			if (allowed) return;
			Alert.alert(
				t({ message: "Notifications are off for Paradev" }),
				t({ message: "Allow notifications in your phone's settings." }),
				[
					{ text: t({ message: "Cancel" }), style: "cancel" },
					{
						text: t({ message: "Open Settings" }),
						onPress: () => void Linking.openSettings(),
					},
				],
			);
		},
	});
	if (!enabled || !notifications.supported) return null;
	const label = t({ message: "Agent notifications" });

	return (
		<SettingsSection label={t({ message: "Notifications" })}>
			<ListRow
				icon={
					<Ionicons
						name="notifications-outline"
						size={20}
						color={theme.mutedForeground}
					/>
				}
				label={label}
				subtitle={t({
					message:
						"When an agent in a cloud workspace you created or pinned finishes, fails, or needs your answer",
				})}
				subtitleLines={3}
				trailing={
					<Switch
						value={wanted === true && permission.data === true}
						disabled={toggle.isPending || permission.isPending}
						onValueChange={(on) => toggle.mutate(on)}
						accessibilityLabel={label}
					/>
				}
				isLast
			/>
		</SettingsSection>
	);
}
