import { Trans } from "@lingui/react/macro";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

export function LoadFailedNotice({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<View className="items-center gap-3 py-6">
			<Text className="text-muted-foreground text-center text-sm">
				{message}
			</Text>
			<Button
				className="h-auto min-h-9 py-1 sm:h-auto"
				size="sm"
				variant="secondary"
				onPress={onRetry}
			>
				<Text>
					<Trans>Try again</Trans>
				</Text>
			</Button>
		</View>
	);
}
