import { useLingui } from "@lingui/react/macro";
import { isArchivedCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { RowLink } from "@/components/RowLink";
import type { CloudWorkspaceRow as CloudWorkspaceRowData } from "@/hooks/useCloudWorkspaces";
import type { HostWorkspacesCacheOps } from "@/hooks/useHostWorkspaces";
import { UserAvatar } from "@/screens/(authenticated)/settings/components/UserAvatar";
import {
	savedTab,
	useLastSessionTabStore,
} from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { useUnreadWorkspacesStore } from "@/screens/(authenticated)/stores/unreadWorkspacesStore";
import { newestPageQuery } from "@/screens/(authenticated)/workspace/[id]/hooks/useStoredChatSnapshot";
import { storedChatsQuery } from "@/screens/(authenticated)/workspace/[id]/hooks/useStoredChats";
import { noteChatOpen } from "@/screens/(authenticated)/workspace/[id]/utils/chatOpenStart";
import {
	PULL_REQUEST_STATUS,
	pullRequestStatus,
} from "@/screens/(authenticated)/workspace/[id]/utils/pullRequest";
import { useAttentionLabel } from "../../hooks/useAttentionLabel";
import type { CloudPullRequest } from "../../hooks/useCloudPullRequests";
import type { GroupBarSpan } from "../../types";
import { cloudRepoIconUrl, repoShortName } from "../../utils/buildCloudSection";
import { cloudRowAttention, isCloudRowUnread } from "../../utils/rowAttention";
import { WorkspaceRowFrame } from "../WorkspaceRowFrame";
import { WorkspaceStatus } from "../WorkspaceStatus";
import { ArchivedCloudRowMenu } from "./components/ArchivedCloudRowMenu";
import {
	CloudStateGlyph,
	cloudGlyphState,
	useCloudGlyphLabel,
} from "./components/CloudStateGlyph";
import { CloudWorkspaceRowMenu } from "./components/CloudWorkspaceRowMenu";
import { UnarchiveButton } from "./components/UnarchiveButton";
import { useIsSandboxWaking } from "./hooks/useIsSandboxWaking";

/** Desktop's DashboardSidebarCloudRow: repo, name, owner if not you, PR, status. */
export function CloudWorkspaceRow({
	row,
	repoFullName,
	showRepo = false,
	pullRequest,
	viewerId,
	cache,
	onCopied,
	card = false,
	group,
}: {
	row: CloudWorkspaceRowData;
	repoFullName: string | null;
	/** Shows the repo's avatar, for a row with no repo header above it. */
	showRepo?: boolean;
	pullRequest?: CloudPullRequest;
	viewerId: string | null;
	cache: HostWorkspacesCacheOps;
	onCopied: () => void;
	/** A cell of Home's wide grid rather than a row of the Cloud list. */
	card?: boolean;
	/** Set for a row inside a group: its colour and piece of the group's bar. */
	group?: { color: string | null; bar: GroupBarSpan | null };
}) {
	const { t } = useLingui();
	const attentionLabel = useAttentionLabel();
	const router = useRouter();
	const queryClient = useQueryClient();
	const archived = isArchivedCloudWorkspaceStatus(row.status);
	const readAt = useUnreadWorkspacesStore((state) => state.cloudReadAt[row.id]);
	const manuallyUnread = useUnreadWorkspacesStore(
		(state) => row.id in state.manualUnread,
	);
	const setManualUnread = useUnreadWorkspacesStore(
		(state) => state.setManualUnread,
	);
	const clearManualUnread = useUnreadWorkspacesStore(
		(state) => state.clearManualUnread,
	);
	const markCloudRead = useUnreadWorkspacesStore(
		(state) => state.markCloudRead,
	);
	const isUnread = isCloudRowUnread(row, readAt, manuallyUnread);
	const toggleUnread = () => {
		if (!isUnread) {
			setManualUnread(row.id);
			return;
		}
		clearManualUnread(row.id);
		if (row.agentStatusAt) markCloudRead(row.id, row.agentStatusAt.getTime());
	};
	const owner = row.createdBy;
	const isMine = owner !== null && owner.userId === viewerId;
	const prStatus = pullRequest
		? PULL_REQUEST_STATUS[pullRequestStatus(pullRequest)]
		: null;
	const [prOwner, prRepo] = pullRequest?.repoFullName.split("/") ?? [];
	const provisioning = row.status === "provisioning";
	const attention = archived
		? null
		: cloudRowAttention(row, readAt, manuallyUnread);
	const failedLabel =
		row.status === "failed"
			? t({ message: "Sandbox stopped responding" })
			: null;
	const name = row.name || t({ message: "Untitled workspace" });
	const glyphLabel = useCloudGlyphLabel();
	const glyphState = cloudGlyphState(row.status, useIsSandboxWaking(row.id));

	const body = (
		<WorkspaceRowFrame
			avatar={
				showRepo
					? {
							name: repoFullName ? repoShortName(repoFullName) : name,
							iconUrl: repoFullName ? cloudRepoIconUrl(repoFullName) : null,
						}
					: null
			}
			name={name}
			nameMuted={archived}
			badge={
				<>
					{owner && !isMine ? (
						<UserAvatar
							name={owner.name}
							image={owner.image}
							className="size-[18px]"
							textClassName="text-[7px]"
						/>
					) : null}
					{glyphState ? <CloudStateGlyph state={glyphState} /> : null}
				</>
			}
			pullRequest={
				prStatus && pullRequest && !archived
					? {
							icon: prStatus.icon,
							ink: prStatus.ink,
							label: t({ message: `Pull request #${pullRequest.number}` }),
							onPress: () =>
								router.push(
									`/(authenticated)/workspace/${row.id}/pull-request/${pullRequest.number}?owner=${encodeURIComponent(prOwner ?? "")}&repo=${encodeURIComponent(prRepo ?? "")}`,
								),
						}
					: null
			}
			status={
				archived ? (
					<UnarchiveButton workspaceId={row.id} />
				) : (
					<WorkspaceStatus
						attention={attention}
						creating={provisioning}
						failedLabel={failedLabel}
						lastActiveAt={row.agentStatusAt?.getTime() ?? null}
					/>
				)
			}
			card={card}
			grouped={group !== undefined}
			bar={group?.bar ?? null}
			onPress={() => {
				noteChatOpen(row.id, Date.now());
				if (!archived && !savedTab(useLastSessionTabStore.getState(), row.id)) {
					void queryClient.prefetchQuery(storedChatsQuery(row.id));
					void queryClient.prefetchQuery(newestPageQuery(row.id));
				}
				router.navigate(`/(authenticated)/workspace/${row.id}`);
			}}
			accessibilityLabel={[
				name,
				provisioning
					? t({ message: "Creating the sandbox" })
					: (failedLabel ?? (attention ? attentionLabel(attention) : null)),
				glyphState ? glyphLabel(glyphState) : null,
				prStatus && pullRequest && !archived
					? t({ message: `Pull request #${pullRequest.number}` })
					: null,
			]
				.filter(Boolean)
				.join(", ")}
			phLabel="cloud-workspace-row"
		/>
	);

	return (
		<RowLink href={`/workspace/${row.id}`}>
			{archived ? (
				<ArchivedCloudRowMenu row={row} cache={cache} onCopied={onCopied}>
					{body}
				</ArchivedCloudRowMenu>
			) : (
				<CloudWorkspaceRowMenu
					row={row}
					cache={cache}
					isUnread={isUnread}
					onToggleUnread={toggleUnread}
					onCopied={onCopied}
				>
					{body}
				</CloudWorkspaceRowMenu>
			)}
		</RowLink>
	);
}
