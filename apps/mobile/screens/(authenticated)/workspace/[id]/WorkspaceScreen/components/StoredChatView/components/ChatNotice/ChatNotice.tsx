import { Trans } from "@lingui/react/macro";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { SystemLine } from "../../../../../components/SystemLine";

export function ChatNotice({
	message,
	onRetry,
}: {
	message: string;
	onRetry?: () => void;
}) {
	return (
		<View className="items-center gap-1 pt-2 pb-4">
			<SystemLine tone="error">{message}</SystemLine>
			{onRetry ? (
				<Pressable
					accessibilityRole="button"
					className="rounded-md px-3 py-1 active:opacity-70"
					hitSlop={8}
					onPress={onRetry}
				>
					<Text className="text-foreground text-[13px] font-semibold">
						<Trans>Try again</Trans>
					</Text>
				</Pressable>
			) : null}
		</View>
	);
}
