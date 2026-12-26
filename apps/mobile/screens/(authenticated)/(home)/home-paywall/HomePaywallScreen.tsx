import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { BRAND } from "@superset/shared/brand";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { useSession } from "@/lib/auth/client";
import { recordUpgradeIntent, useUpgrade } from "@/lib/upgrade";
import { useOrganizations } from "@/screens/(authenticated)/hooks/useOrganizations";
import { OrganizationHeaderButton } from "../home/components/OrganizationHeaderButton";

const PLAN_POLL_MS = 10_000;

/** Home content for accounts whose active org has no paid plan. The shell
 * stays fully navigable — the org switcher sheet also carries the Settings
 * entry, so plan changes, org switches, and account deletion all use the
 * normal surfaces. The trpc middleware is the actual wall. */
export function HomePaywallScreen() {
	const { t } = useLingui();
	const appName = BRAND.NAME;
	const theme = useTheme();
	const router = useRouter();
	const { refetch } = useSession();
	const { activeOrganization } = useOrganizations();
	const { isResolved, canUpgrade, upgradeHost, upgrade, isUpgrading } =
		useUpgrade();

	useEffect(() => {
		if (isResolved && !canUpgrade) recordUpgradeIntent("mobile-app");
	}, [isResolved, canUpgrade]);

	// Paying happens in the browser, so the plan flips while this screen is
	// up or backgrounded. iOS freezes timers in the background; the AppState
	// listener is the resume path.
	useEffect(() => {
		const interval = setInterval(() => void refetch(), PLAN_POLL_MS);
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") void refetch();
		});
		return () => {
			clearInterval(interval);
			subscription.remove();
		};
	}, [refetch]);

	return (
		<>
			<OrganizationHeaderButton
				name={activeOrganization?.name}
				logo={activeOrganization?.logo}
				onPress={() => {
					void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
					router.push("/(authenticated)/settings");
				}}
			/>
			<ScrollView
				className="flex-1 bg-background"
				contentContainerClassName="grow items-center justify-center gap-6 p-6"
			>
				<View
					className="size-16 items-center justify-center rounded-full"
					style={{ backgroundColor: theme.muted }}
				>
					<Ionicons name="lock-closed" size={32} color={theme.foreground} />
				</View>

				<View className="items-center gap-2">
					<Text className="text-2xl font-semibold text-foreground">
						<Trans>{appName} Mobile is part of Pro</Trans>
					</Text>
					<Text className="text-center text-base text-muted-foreground">
						{activeOrganization
							? t({
									message: `${activeOrganization.name} is on the Free plan. ${appName} Mobile is available for organizations on Pro.`,
								})
							: t({
									message: `This organization is on the Free plan. ${appName} Mobile is available for organizations on Pro.`,
								})}
					</Text>
					{upgradeHost ? (
						<Text className="text-center text-base text-muted-foreground">
							<Trans>Upgrade to Pro at {upgradeHost}</Trans>
						</Text>
					) : null}
				</View>

				{canUpgrade ? (
					<Button
						size="lg"
						className="h-auto min-h-11 w-4/5 max-w-sm py-2 sm:h-auto"
						disabled={isUpgrading}
						onPress={upgrade}
					>
						<Text className="text-center">
							<Trans>Upgrade</Trans>
						</Text>
					</Button>
				) : null}
				<Button
					variant="secondary"
					size="lg"
					className="h-auto min-h-11 w-4/5 max-w-sm py-2 sm:h-auto"
					onPress={() =>
						router.push("/(authenticated)/settings/switch-account")
					}
				>
					<Text className="text-center">
						<Trans>Switch account</Trans>
					</Text>
				</Button>
			</ScrollView>
		</>
	);
}
