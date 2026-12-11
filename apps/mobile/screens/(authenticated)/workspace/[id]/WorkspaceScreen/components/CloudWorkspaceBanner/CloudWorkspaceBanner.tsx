import { Trans } from "@lingui/react/macro";
import { CloudOff } from "lucide-react-native";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

/** A cloud workspace that will not start, over the workspace: billing refused it, or its wake failed. */
export function CloudWorkspaceBanner({
	message,
	top,
	retrying,
	onRetry,
	onManagePlan,
}: {
	message: string;
	top: number;
	retrying: boolean;
	onRetry: () => void;
	onManagePlan?: () => void;
}) {
	return (
		<View
			className="absolute inset-x-0 z-20 px-4"
			pointerEvents="box-none"
			style={{ top }}
		>
			<View className="bg-popover border-border gap-2.5 rounded-xl border p-3 shadow-md">
				<View className="flex-row items-start gap-2">
					<Icon as={CloudOff} className="text-destructive mt-0.5 size-4" />
					<Text
						accessibilityLiveRegion="polite"
						className="text-popover-foreground flex-1 text-sm"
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
