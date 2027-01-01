import { Trans } from "@lingui/react/macro";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

/** What stands in for content that is loading or could not be loaded. */
export function HostReadState({
	status,
	message,
	onRetry,
}: {
	status: "pending" | "failed";
	message: string;
	onRetry: () => Promise<unknown>;
}) {
	const [retrying, setRetrying] = useState(false);

	if (status === "pending") {
		return (
			<View className="items-center py-20">
				<ActivityIndicator />
			</View>
		);
	}

	const retry = async () => {
		setRetrying(true);
		try {
			await onRetry();
		} finally {
			setRetrying(false);
		}
	};

	return (
		<View className="items-center gap-4 px-10 py-20">
			<Text className="text-muted-foreground text-center text-sm">
				{message}
			</Text>
			<Button
				accessibilityState={{ busy: retrying }}
				disabled={retrying}
				onPress={() => void retry()}
				variant="secondary"
			>
				{retrying ? <ActivityIndicator size={12} /> : null}
				<Text>
					<Trans>Try again</Trans>
				</Text>
			</Button>
		</View>
	);
}
