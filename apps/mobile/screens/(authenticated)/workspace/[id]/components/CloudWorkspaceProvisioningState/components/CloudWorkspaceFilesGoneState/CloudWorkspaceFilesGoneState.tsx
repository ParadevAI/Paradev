import { Trans, useLingui } from "@lingui/react/macro";
import { AlertCircle } from "lucide-react-native";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { useCreateCloudWorkspace } from "@/screens/(authenticated)/hooks/useCreateCloudWorkspace";
import { ArchiveWorkspaceButton } from "../ArchiveWorkspaceButton";
import { BranchLine } from "../BranchLine";
import { Frame } from "../Frame";
import { Heading } from "../Heading";

export function CloudWorkspaceFilesGoneState({
	cloud,
}: {
	cloud: CloudWorkspaceRow;
}) {
	const { t } = useLingui();
	const create = useCreateCloudWorkspace();
	const starting = useRef(false);
	const { branch } = cloud;
	const startFresh = () => {
		if (starting.current) return;
		starting.current = true;
		create.mutate(
			{
				branch,
				environmentId: cloud.environmentId,
				agent: null,
				model: null,
				effort: null,
				attachmentFileIds: [],
				message: { text: "", attachments: [] },
				source: "mobile_files_gone",
			},
			{
				onSettled: () => {
					starting.current = false;
				},
			},
		);
	};

	return (
		<Frame icon={AlertCircle} iconClassName="text-destructive">
			<Heading
				title={t({ message: "Workspace files are gone" })}
				name={cloud.name}
			/>
			<BranchLine branch={branch} />
			<Text className="text-muted-foreground max-w-[300px] text-center text-[13px] leading-relaxed">
				<Trans>
					This workspace's files could not be kept, so it can't start again.
				</Trans>
			</Text>
			<Button
				className="h-auto min-h-10 sm:h-auto"
				disabled={create.isPending}
				onPress={startFresh}
			>
				<Text className="shrink text-center">
					{t({ message: `Start a new workspace from ${branch}` })}
				</Text>
			</Button>
			<ArchiveWorkspaceButton
				workspaceId={cloud.id}
				ownerId={cloud.createdByUserId}
			/>
		</Frame>
	);
}
