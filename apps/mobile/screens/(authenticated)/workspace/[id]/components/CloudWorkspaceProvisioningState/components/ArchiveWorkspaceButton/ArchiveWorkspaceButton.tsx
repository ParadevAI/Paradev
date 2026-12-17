import { Trans } from "@lingui/react/macro";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useArchiveAndLeave } from "../../../../hooks/useArchiveAndLeave";

export function ArchiveWorkspaceButton({
	workspaceId,
}: {
	workspaceId: string;
}) {
	const archiveAndLeave = useArchiveAndLeave();

	return (
		<Button variant="secondary" onPress={() => archiveAndLeave(workspaceId)}>
			<Text>
				<Trans>Archive workspace</Trans>
			</Text>
		</Button>
	);
}
