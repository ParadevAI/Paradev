import { Trans } from "@lingui/react/macro";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";

export function HistoryFailedRow({
	retrying,
	onRetry,
}: {
	retrying: boolean;
	onRetry: () => void;
}) {
	return (
		<View className="h-10 items-center justify-center">
			{retrying ? (
				<ActivityIndicator />
			) : (
				<Pressable
					accessibilityRole="button"
					className="rounded-md px-3 py-1.5 active:opacity-70"
					hitSlop={8}
					onPress={onRetry}
				>
					<Text className="text-muted-foreground text-[13px] font-medium">
						<Trans>Couldn't load earlier messages. Retry</Trans>
					</Text>
				</Pressable>
			)}
		</View>
	);
}
