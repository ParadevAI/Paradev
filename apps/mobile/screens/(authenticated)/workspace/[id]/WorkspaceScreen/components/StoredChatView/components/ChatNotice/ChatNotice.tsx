import { Trans } from "@lingui/react/macro";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { SystemLine } from "../../../../../components/SystemLine";

export function ChatNotice({
	message,
	retrying = false,
	onRetry,
}: {
	/** Without one, the row is the earlier-messages retry. */
	message?: string;
	retrying?: boolean;
	onRetry?: () => void;
}) {
	return (
		<View className="min-h-10 items-center justify-center gap-1 py-2">
			{message ? <SystemLine tone="error">{message}</SystemLine> : null}
			{retrying ? (
				<ActivityIndicator />
			) : onRetry ? (
				<Pressable
					accessibilityRole="button"
					className="rounded-md px-3 py-1.5 active:opacity-70"
					hitSlop={8}
					onPress={onRetry}
				>
					<Text className="text-muted-foreground text-[13px] font-medium">
						{message ? (
							<Trans>Try again</Trans>
						) : (
							<Trans>Couldn't load earlier messages. Retry</Trans>
						)}
					</Text>
				</Pressable>
			) : null}
		</View>
	);
}
