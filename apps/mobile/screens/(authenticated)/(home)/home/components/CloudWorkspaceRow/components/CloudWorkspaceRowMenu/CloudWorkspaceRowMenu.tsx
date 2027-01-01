import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { itemFromCloudRow } from "@/hooks/useCloudWorkspaceItems";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import type { HostWorkspacesCacheOps } from "@/hooks/useHostWorkspaces";
import { usePinnedWorkspacesStore } from "@/screens/(authenticated)/stores/pinnedWorkspacesStore";
import { WorkspaceRowMenu } from "../../../WorkspaceRow/components/WorkspaceRowMenu";
import { useWorkspaceRowActions } from "../../../WorkspaceRow/hooks/useWorkspaceRowActions";

export function CloudWorkspaceRowMenu({
	row,
	isMine,
	cache,
	isUnread,
	onToggleUnread,
	onCopied,
	children,
}: {
	row: CloudWorkspaceRow;
	isMine: boolean;
	cache: HostWorkspacesCacheOps;
	isUnread: boolean;
	onToggleUnread: () => void;
	onCopied: () => void;
	children: ReactNode;
}) {
	const router = useRouter();
	const pinned = usePinnedWorkspacesStore((state) => row.id in state.pinnedAt);
	const togglePin = usePinnedWorkspacesStore((state) => state.togglePin);
	const { renameWorkspace, deleteWorkspace, copyId } = useWorkspaceRowActions(
		itemFromCloudRow(row),
		cache,
		[],
		row.status,
		onCopied,
	);
	return (
		<WorkspaceRowMenu
			canRename={isLiveCloudWorkspaceStatus(row.status)}
			canDelete={isMine && row.status !== "provisioning"}
			isCloud
			isUnread={isUnread}
			onToggleUnread={onToggleUnread}
			pinned={pinned}
			onTogglePin={() => togglePin(row.id)}
			onRename={() => void renameWorkspace()}
			onDelete={deleteWorkspace}
			onCopyId={copyId}
			onShare={() =>
				router.push({
					pathname: "/(authenticated)/workspace/[id]/share",
					params: { id: row.id },
				})
			}
			link={{ href: `/workspace/${row.id}`, onCopied }}
		>
			{children}
		</WorkspaceRowMenu>
	);
}
