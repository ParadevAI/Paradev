import { Trans } from "@lingui/react/macro";
import { useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";

export function AgentPickerNotice({
	message,
	onRetry,
}: {
	message: string;
	onRetry: (() => Promise<unknown>) | null;
}) {
	const theme = useTheme();
	const [checking, setChecking] = useState(false);
	return (
		<View className="items-center gap-3 py-6">
			<Text
				className="text-center text-sm"
				style={{ color: theme.mutedForeground }}
			>
				{message}
			</Text>
			{onRetry ? (
				<Button
					size="sm"
					variant="secondary"
					disabled={checking}
					onPress={() => {
						setChecking(true);
						void onRetry().finally(() => setChecking(false));
					}}
				>
					<Text>
						{checking ? <Trans>Checking…</Trans> : <Trans>Try again</Trans>}
					</Text>
				</Button>
			) : null}
		</View>
	);
}
