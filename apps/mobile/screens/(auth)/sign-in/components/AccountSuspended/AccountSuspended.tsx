import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Alert, Linking, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";

export function AccountSuspended({ onSwitch }: { onSwitch: () => void }) {
	const theme = useTheme();
	return (
		<ScrollView
			className="flex-1 bg-background"
			contentContainerClassName="grow items-center justify-center gap-6 p-6"
		>
			<View className="size-16 items-center justify-center rounded-full bg-muted">
				<Ionicons
					name="shield-outline"
					size={32}
					color={theme.mutedForeground}
				/>
			</View>
			<View className="max-w-sm items-center gap-2">
				<Text
					accessibilityRole="header"
					className="text-center text-2xl font-semibold text-foreground"
				>
					<Trans>Your account has been suspended</Trans>
				</Text>
				<Text className="text-center text-base text-muted-foreground">
					<Trans>
						You can’t sign in to Paradev with this account. If you think this is
						a mistake, contact support.
					</Trans>
				</Text>
			</View>
			<View className="w-full max-w-sm gap-3">
				<Button
					size="lg"
					className="h-auto min-h-12 py-3"
					onPress={() =>
						Linking.openURL(COMPANY.MAIL_TO).catch(() =>
							Alert.alert(COMPANY.SUPPORT_EMAIL),
						)
					}
				>
					<Text>
						<Trans>Contact support</Trans>
					</Text>
				</Button>
				<Button
					size="lg"
					variant="outline"
					className="h-auto min-h-12 py-3"
					onPress={onSwitch}
				>
					<Text className="text-center">
						<Trans>Sign in with another account</Trans>
					</Text>
				</Button>
			</View>
		</ScrollView>
	);
}
