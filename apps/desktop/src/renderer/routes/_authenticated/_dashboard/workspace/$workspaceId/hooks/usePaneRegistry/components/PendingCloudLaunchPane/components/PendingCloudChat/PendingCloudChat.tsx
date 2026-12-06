import { Trans, useLingui } from "@lingui/react/macro";
import type { RendererContext } from "@superset/panes";
import { useMemo, useState } from "react";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { provisioningSince } from "renderer/routes/_authenticated/_dashboard/utils/provisioningSince";
import { CloudWorkspaceFailedNotice } from "renderer/routes/_authenticated/_dashboard/workspace/components/CloudWorkspaceFailedNotice";
import {
	CLOUD_START_STUCK_AFTER_SECONDS,
	useElapsedAtLeast,
} from "renderer/routes/_authenticated/_dashboard/workspace/hooks/useElapsedSeconds";
import type {
	PaneViewerData,
	PendingCloudLaunchPaneData,
} from "../../../../../../types";
import { chatDraftKey } from "../../../../utils/chatDraftKey";
import { DraftChat } from "../../../ChatPane/components/AcpChatPane/components/DraftChat";
import { WorkingFor } from "../../../ChatSession/components/Transcript/components/TurnGroupSection/components/WorkingFor";

export function PendingCloudChat({
	ctx,
	workspaceId,
}: {
	ctx: RendererContext<PaneViewerData>;
	workspaceId: string;
}) {
	const { t } = useLingui();
	const data = ctx.pane.data as PendingCloudLaunchPaneData;
	const [since] = useState(() => provisioningSince(workspaceId));
	const { workspaces } = useCloudWorkspaces();
	const row = workspaces?.find(({ id }) => id === workspaceId);
	const failed = row?.status === "failed";
	const slow = useElapsedAtLeast(since, CLOUD_START_STUCK_AFTER_SECONDS);
	const launched = useMemo(
		() =>
			data.launchPrompt
				? [{ type: "text" as const, text: data.launchPrompt }]
				: undefined,
		[data.launchPrompt],
	);
	const queued = useMemo(() => data.queuedPrompts ?? [], [data.queuedPrompts]);
	return (
		<DraftChat
			draftKey={chatDraftKey(data.draftId)}
			isActive={ctx.isActive}
			launched={launched}
			onQueue={(content) => {
				const current = ctx.store
					.getState()
					.tabs.flatMap((tab) => Object.values(tab.panes))
					.find((pane) => pane.id === ctx.pane.id)?.data as
					| PendingCloudLaunchPaneData
					| undefined;
				if (!current) return;
				ctx.actions.updateData({
					...current,
					queuedPrompts: [...(current.queuedPrompts ?? []), content],
				});
			}}
			queued={queued}
			status={
				failed ? (
					<CloudWorkspaceFailedNotice
						workspaceId={workspaceId}
						workspaceName={row?.name ?? ""}
					/>
				) : (
					<>
						<WorkingFor
							label={t({ message: "Starting cloud workspace" })}
							startedAtMs={since}
						/>
						{slow && (
							<p className="text-muted-foreground text-xs">
								<Trans>
									This is taking longer than usual. The sandbox may still be
									pulling its image. It keeps going whether this window is open
									or not.
								</Trans>
							</p>
						)}
					</>
				)
			}
			workspaceId={workspaceId}
		/>
	);
}
