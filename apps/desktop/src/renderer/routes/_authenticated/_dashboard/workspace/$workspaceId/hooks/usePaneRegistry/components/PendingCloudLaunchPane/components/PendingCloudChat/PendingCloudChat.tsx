import { useLingui } from "@lingui/react/macro";
import type { RendererContext } from "@superset/panes";
import { SANDBOX_PROVISIONING_STATUS } from "@superset/shared/sandbox/reach";
import { useWorkspaceClient } from "@superset/workspace-client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { getHostServiceHeaders } from "renderer/lib/host-service-auth";
import { provisioningSince } from "renderer/routes/_authenticated/_dashboard/utils/provisioningSince";
import { CloudWorkspaceFailedNotice } from "renderer/routes/_authenticated/_dashboard/workspace/components/CloudWorkspaceFailedNotice";
import type {
	PaneViewerData,
	PendingCloudLaunchPaneData,
} from "../../../../../../types";
import { chatDraftKey } from "../../../../utils/chatDraftKey";
import { DraftChat } from "../../../ChatPane/components/AcpChatPane/components/DraftChat";
import { WorkingFor } from "../../../ChatSession/components/Transcript/components/TurnGroupSection/components/WorkingFor";
import { PENDING_CLOUD_LAUNCH_POLL_MS } from "../../hooks/usePendingCloudLaunch/constants";
import { pendingComposerOptions } from "./utils/pendingComposerOptions";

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
	const provisioning = row?.status === "provisioning";
	const { hostUrl } = useWorkspaceClient();
	const gateGaveUp = useQuery({
		queryKey: ["cloud-workspace", "gate-hold", hostUrl],
		enabled: provisioning,
		retry: false,
		refetchInterval: PENDING_CLOUD_LAUNCH_POLL_MS,
		queryFn: async () =>
			(
				await fetch(`${hostUrl}/trpc/health.check`, {
					headers: getHostServiceHeaders(hostUrl),
					cache: "no-store",
				})
			).status === SANDBOX_PROVISIONING_STATUS,
	});
	const launched = useMemo(
		() =>
			data.launchPrompt
				? [{ type: "text" as const, text: data.launchPrompt }]
				: undefined,
		[data.launchPrompt],
	);
	const queued = useMemo(() => data.queuedPrompts ?? [], [data.queuedPrompts]);
	const composerOptions = useMemo(
		() =>
			pendingComposerOptions(data, {
				model: t({ message: "Model" }),
				defaultModel: t({ message: "Default" }),
			}),
		[data, t],
	);
	return (
		<DraftChat
			composerOptions={composerOptions}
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
				failed || (provisioning && gateGaveUp.data) ? (
					<CloudWorkspaceFailedNotice
						failed={failed}
						workspaceId={workspaceId}
						workspaceName={row?.name ?? ""}
					/>
				) : (
					<WorkingFor
						label={t({ message: "Starting cloud workspace…" })}
						startedAtMs={since}
					/>
				)
			}
			workspaceId={workspaceId}
		/>
	);
}
