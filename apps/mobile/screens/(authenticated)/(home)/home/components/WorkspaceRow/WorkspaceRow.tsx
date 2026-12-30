import { useLingui } from "@lingui/react/macro";
import type { SelectGithubPullRequest } from "@superset/db/schema";
import { getWorkspaceActivityTime } from "@superset/shared/workspace-activity";
import { useRouter } from "expo-router";
import { RowLink } from "@/components/RowLink";
import type {
	HostWorkspaceItem,
	HostWorkspacesCacheOps,
} from "@/hooks/useHostWorkspaces";
import { useSession } from "@/lib/auth/client";
import { warmChatSession } from "@/lib/chat";
import { pullRequestFromUrl } from "@/lib/pull-request-links";
import { useLastSessionTabStore } from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { usePinnedWorkspacesStore } from "@/screens/(authenticated)/stores/pinnedWorkspacesStore";
import { pullRequestParams } from "@/screens/(authenticated)/workspace/[id]/pull-request/[pullRequestId]/utils/pullRequestParams";
import { noteChatOpen } from "@/screens/(authenticated)/workspace/[id]/utils/chatOpenStart";
import {
	PULL_REQUEST_STATUS,
	pullRequestStatus,
} from "@/screens/(authenticated)/workspace/[id]/utils/pullRequest";
import { useAttentionLabel } from "../../hooks/useAttentionLabel";
import type {
	TerminalAttention,
	TerminalRowData,
} from "../../hooks/useHostTerminals";
import type { GroupBarSpan } from "../../types";
import { WorkspaceRowFrame } from "../WorkspaceRowFrame";
import { WorkspaceStatus } from "../WorkspaceStatus";
import { SessionMarks } from "./components/SessionMarks";
import {
	WorkspaceRowMenu,
	type WorkspaceRowMenuProps,
} from "./components/WorkspaceRowMenu";
import { useWorkspaceMove } from "./hooks/useWorkspaceMove";
import { useWorkspaceRowActions } from "./hooks/useWorkspaceRowActions";
import { rememberedChat } from "./utils/rememberedChat";

export function WorkspaceRow({
	workspace,
	avatar = null,
	pullRequest,
	cache,
	attention,
	sessions,
	onCopied,
	card = false,
	groups,
	group,
	disabled = false,
}: {
	workspace: HostWorkspaceItem;
	/** The project's avatar, for a row with no project header above it. */
	avatar?: { name: string; iconUrl: string | null } | null;
	pullRequest?: SelectGithubPullRequest;
	cache: HostWorkspacesCacheOps;
	attention?: TerminalAttention | null;
	sessions: TerminalRowData[];
	/** Copy ID landed on the pasteboard; the screen shows its "Copied" notice. */
	onCopied: () => void;
	/** A cell of Home's wide grid rather than a row indented under its project. */
	card?: boolean;
	groups?: WorkspaceRowMenuProps["groups"];
	/** Set for a row inside a group: its colour and piece of the group's bar. */
	group?: { color: string | null; bar: GroupBarSpan | null };
	disabled?: boolean;
}) {
	const { data: viewer } = useSession();
	const viewerId = viewer?.user.id;
	const { t } = useLingui();
	const attentionLabel = useAttentionLabel();
	const router = useRouter();
	const prIcon = pullRequest
		? PULL_REQUEST_STATUS[pullRequestStatus(pullRequest)]
		: null;
	const {
		renameWorkspace,
		deleteWorkspace,
		copyId,
		shareWorkspace,
		isUnread,
		toggleUnread,
	} = useWorkspaceRowActions(workspace, cache, sessions, undefined, onCopied);
	const move = useWorkspaceMove(workspace, cache, false);
	// A manual mark reads as `review` — desktop's rollup ranks it lowest, so
	// any live status the sessions are reporting keeps the slot.
	const rowAttention = attention ?? (isUnread ? "review" : null);
	const pinned = usePinnedWorkspacesStore(
		(state) => workspace.id in state.pinnedAt,
	);
	const togglePin = usePinnedWorkspacesStore((state) => state.togglePin);

	const activity = Math.max(
		getWorkspaceActivityTime(workspace),
		...sessions.map((session) => session.ts),
	);
	const pullRequestLabel = pullRequest
		? t({ message: `Pull request #${pullRequest.prNumber}` })
		: null;

	const href = `/workspace/${workspace.id}`;

	return (
		<RowLink href={href}>
			<WorkspaceRowMenu
				canRename
				canDelete={!!viewerId && workspace.createdByUserId === viewerId}
				isCloud={false}
				isUnread={isUnread}
				onToggleUnread={toggleUnread}
				pinned={pinned}
				onTogglePin={() => togglePin(workspace.id)}
				onRename={() => void renameWorkspace()}
				onDelete={deleteWorkspace}
				onCopyId={copyId}
				onShare={shareWorkspace}
				link={{ href, onCopied }}
				move={move}
				groups={groups}
			>
				<WorkspaceRowFrame
					avatar={avatar}
					pullRequest={
						prIcon && pullRequest && pullRequestLabel
							? {
									icon: prIcon.icon,
									ink: prIcon.ink,
									label: pullRequestLabel,
									onPress: () =>
										router.push({
											pathname: "/workspace/[id]/pull-request/[pullRequestId]",
											params: pullRequestParams({
												workspaceId: workspace.id,
												pullNumber: pullRequest.prNumber,
												...pullRequestFromUrl(pullRequest.url),
											}),
										}),
								}
							: null
					}
					status={
						<WorkspaceStatus
							attention={rowAttention}
							creating={false}
							lastActiveAt={activity > 0 ? activity : null}
						/>
					}
					name={workspace.name}
					trailing={
						sessions.length > 0 ? <SessionMarks sessions={sessions} /> : null
					}
					card={card}
					grouped={group !== undefined}
					bar={group?.bar ?? null}
					onPress={() => {
						noteChatOpen(workspace.id, Date.now());
						const chat = rememberedChat(
							useLastSessionTabStore.getState(),
							workspace,
							cache.resolveHostUrl,
						);
						if (chat) void warmChatSession(chat).catch(() => {});
						router.navigate(`/(authenticated)${href}`);
					}}
					disabled={disabled}
					accessibilityLabel={[
						workspace.name,
						rowAttention ? attentionLabel(rowAttention) : null,
						pullRequestLabel,
					]
						.filter(Boolean)
						.join(", ")}
					phLabel="workspace-row"
				/>
			</WorkspaceRowMenu>
		</RowLink>
	);
}
