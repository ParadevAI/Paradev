import { Trans } from "@lingui/react/macro";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";

/** Shown over a pull request that is still on screen but could not be refreshed. */
export function RefreshFailedNotice({
	retrying,
	onRetry,
}: {
	retrying: boolean;
	onRetry: () => void;
}) {
	return (
		<View className="bg-muted mx-4 flex-row items-center justify-between gap-3 rounded-lg px-3 py-2">
			<Text className="text-muted-foreground flex-1 text-[13px]">
				<Trans>Could not refresh this pull request.</Trans>
			</Text>
			<Pressable
				accessibilityRole="button"
				accessibilityState={{ busy: retrying }}
				className={retrying ? "opacity-50" : "active:opacity-60"}
				disabled={retrying}
				hitSlop={12}
				onPress={onRetry}
			>
				<Text className="font-medium text-[13px]">
					<Trans>Try again</Trans>
				</Text>
			</Pressable>
		</View>
	);
}
