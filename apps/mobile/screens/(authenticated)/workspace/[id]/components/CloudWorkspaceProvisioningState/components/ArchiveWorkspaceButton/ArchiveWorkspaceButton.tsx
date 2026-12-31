import { Trans } from "@lingui/react/macro";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useSession } from "@/lib/auth/client";
import { useArchiveAndLeave } from "../../../../hooks/useArchiveAndLeave";

export function ArchiveWorkspaceButton({
	workspaceId,
	ownerId,
}: {
	workspaceId: string;
	ownerId: string | null;
}) {
	const { data: viewer } = useSession();
	const viewerId = viewer?.user.id;
	const archiveAndLeave = useArchiveAndLeave();
	if (!viewerId || ownerId !== viewerId) return null;

	return (
		<Button
			className="h-auto min-h-10"
			variant="secondary"
			onPress={() => archiveAndLeave(workspaceId)}
		>
			<Text>
				<Trans>Archive workspace</Trans>
			</Text>
		</Button>
	);
}
