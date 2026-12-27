import { Trans } from "@lingui/react/macro";
import { CloudOff } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { WorkspacePlaceholder } from "../WorkspacePlaceholder";

export function CloudWorkspaceRefusedState({
	title,
	message,
	retrying,
	onRetry,
	onManagePlan,
}: {
	title: string;
	message: string;
	retrying: boolean;
	onRetry: () => void;
	onManagePlan?: () => void;
}) {
	return (
		<WorkspacePlaceholder
			action={
				<View className="flex-row gap-2">
					<Button
						accessibilityState={{ busy: retrying }}
						disabled={retrying}
						onPress={onRetry}
						variant="secondary"
					>
						{retrying ? <ActivityIndicator size={12} /> : null}
						<Text>
							<Trans>Try again</Trans>
						</Text>
					</Button>
					{onManagePlan ? (
						<Button onPress={onManagePlan}>
							<Text>
								<Trans>Manage plan</Trans>
							</Text>
						</Button>
					) : null}
				</View>
			}
			body={message}
			icon={CloudOff}
			onRefresh={onRetry}
			refreshing={false}
			title={title}
		/>
	);
}
