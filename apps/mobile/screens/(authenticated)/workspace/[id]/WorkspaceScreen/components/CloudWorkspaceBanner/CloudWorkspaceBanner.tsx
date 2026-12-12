import { Trans } from "@lingui/react/macro";
import { CloudOff } from "lucide-react-native";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

/** A strip along the workspace's bottom edge, as on desktop: billing refused the cloud workspace, or its wake failed. */
export function CloudWorkspaceBanner({
	message,
	retrying,
	onRetry,
	onManagePlan,
}: {
	message: string;
	retrying: boolean;
	onRetry: () => void;
	onManagePlan?: () => void;
}) {
	return (
		<View className="bg-background border-border border-t px-4 py-2.5">
			<View className="gap-2.5">
				<View className="flex-row items-start gap-2">
					<Icon as={CloudOff} className="text-destructive mt-0.5 size-4" />
					<Text
						accessibilityLiveRegion="polite"
						className="text-foreground flex-1 text-sm"
					>
						{message}
					</Text>
				</View>
				<View className="flex-row justify-end gap-2">
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ busy: retrying }}
						className="bg-secondary h-8 flex-row items-center justify-center gap-1.5 rounded-md px-4 active:opacity-80"
						disabled={retrying}
						onPress={onRetry}
					>
						{retrying ? <ActivityIndicator size={12} /> : null}
						<Text className="text-sm font-medium">
							<Trans>Try again</Trans>
						</Text>
					</Pressable>
					{onManagePlan ? (
						<Pressable
							accessibilityRole="button"
							className="bg-primary h-8 flex-row items-center justify-center rounded-md px-4 active:opacity-80"
							onPress={onManagePlan}
						>
							<Text className="text-primary-foreground text-sm font-medium">
								<Trans>Manage plan</Trans>
							</Text>
						</Pressable>
					) : null}
				</View>
			</View>
		</View>
	);
}
