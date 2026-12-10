import { Trans } from "@lingui/react/macro";
import { View } from "react-native";
import { Text } from "@/components/ui/text";

export function ChatEmptyState() {
	return (
		<View
			className="absolute inset-0 items-center justify-center gap-1.5 px-10"
			pointerEvents="none"
		>
			<Text className="text-center font-semibold text-[17px] tracking-[-0.2px]">
				<Trans>No messages yet</Trans>
			</Text>
			<Text className="text-muted-foreground text-center text-[15px] leading-[21px]">
				<Trans>Send a message to start this chat.</Trans>
			</Text>
		</View>
	);
}
