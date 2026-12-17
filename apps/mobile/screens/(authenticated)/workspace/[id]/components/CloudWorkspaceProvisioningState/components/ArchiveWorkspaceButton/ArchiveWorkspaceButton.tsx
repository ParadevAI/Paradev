import { Trans, useLingui } from "@lingui/react/macro";
import { Alert } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useCloudWorkspaceActions } from "@/hooks/useCloudWorkspaceActions";

export function ArchiveWorkspaceButton({
	workspaceId,
}: {
	workspaceId: string;
}) {
	const { t } = useLingui();
	const { archive } = useCloudWorkspaceActions();

	return (
		<Button
			variant="secondary"
			onPress={() =>
				void archive(workspaceId).catch(() =>
					Alert.alert(t({ message: "Archive failed" })),
				)
			}
		>
			<Text>
				<Trans>Archive workspace</Trans>
			</Text>
		</Button>
	);
}
