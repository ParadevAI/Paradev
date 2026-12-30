import { Trans } from "@lingui/react/macro";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

export function HomeEmptyState({
	onNewWorkspace,
}: {
	onNewWorkspace?: () => void;
}) {
	return (
		<View className="grow items-center justify-center gap-4 px-8 py-16">
			<View className="items-center gap-1">
				<Text className="text-center text-[15px] font-medium text-muted-foreground">
					<Trans>No workspaces yet</Trans>
				</Text>
				<Text className="text-center text-[15px] text-muted-foreground">
					<Trans>Workspaces you create will appear here</Trans>
				</Text>
			</View>
			{onNewWorkspace ? (
				<Button
					className="h-auto min-h-10"
					variant="secondary"
					onPress={onNewWorkspace}
				>
					<Text>
						<Trans>New workspace</Trans>
					</Text>
				</Button>
			) : null}
		</View>
	);
}
