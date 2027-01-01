import { Trans } from "@lingui/react/macro";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

/** The workspace that asked for the sign-in is getting it, or did not get it. */
export function WorkspaceUpdate({
	failed,
	onRetry,
}: {
	failed: boolean;
	onRetry: () => void;
}) {
	return failed ? (
		<View className="gap-5">
			<Text accessibilityLiveRegion="polite">
				<Trans>
					You are signed in, but the workspace did not get the new sign-in.
				</Trans>
			</Text>
			<Button className="h-auto min-h-11" onPress={onRetry}>
				<Text className="shrink text-center">
					<Trans>Try again</Trans>
				</Text>
			</Button>
		</View>
	) : (
		<View
			className="flex-row items-center justify-center gap-2 py-8"
			accessibilityLiveRegion="polite"
		>
			<ActivityIndicator size="small" />
			<Text variant="muted" className="shrink">
				<Trans>Updating the workspace…</Trans>
			</Text>
		</View>
	);
}
