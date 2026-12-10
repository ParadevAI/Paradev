import type { ReactNode } from "react";
import type { HostShapedWorkspace } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { useSandboxAccess } from "renderer/routes/_authenticated/providers/SandboxAccessProvider";
import { AgentCredentialsChangedBanner } from "./components/AgentCredentialsChangedBanner";
import { BoxOutOfMemoryBanner } from "./components/BoxOutOfMemoryBanner";
import { CloudUsageRefusedBanner } from "./components/CloudUsageRefusedBanner";
import { CloudUsageStoppingBanner } from "./components/CloudUsageStoppingBanner";
import { CloudWorkspaceFilesGoneBanner } from "./components/CloudWorkspaceFilesGoneBanner";
import { CloudWorkspaceNotStartedBanner } from "./components/CloudWorkspaceNotStartedBanner";
import { filesGone, notStartedFor } from "./utils/filesGone";

/** Keeps loaded panes accessible while reporting cloud workspace limits. */
export function WorkspaceHostGate({
	workspace,
	children,
}: {
	workspace: HostShapedWorkspace;
	children: ReactNode;
}) {
	const { agentsToRestart, usageRefusal, notStarted } = useSandboxAccess();
	const { workspaces: cloudWorkspaces } = useCloudWorkspaces();
	const cloudRow = cloudWorkspaces?.find((row) => row.id === workspace.hostId);
	const isCloudWorkspace = Boolean(cloudRow);
	const stoppingAtLimit = Boolean(cloudRow?.usageStopAt);
	const shownNotStarted = notStartedFor(workspace.hostId, notStarted, cloudRow);

	// The wrapper renders unconditionally — dropping it when the host is
	// reachable would move `children` in the tree and remount the whole
	// workspace on every reconnect.
	return (
		<div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
			<div className="flex min-h-0 min-w-0 flex-1">{children}</div>
			{agentsToRestart?.workspaceId === workspace.hostId ? (
				<AgentCredentialsChangedBanner
					workspaceId={workspace.id}
					cloudWorkspaceId={workspace.hostId}
					agents={agentsToRestart.agents}
				/>
			) : null}
			{isCloudWorkspace ? (
				<BoxOutOfMemoryBanner workspaceId={workspace.hostId} />
			) : null}
			{stoppingAtLimit ? <CloudUsageStoppingBanner /> : null}
			{usageRefusal?.workspaceId === workspace.hostId ? (
				<CloudUsageRefusedBanner
					workspaceId={workspace.hostId}
					error={usageRefusal.error}
				/>
			) : null}
			{cloudRow && filesGone(cloudRow) ? (
				<CloudWorkspaceFilesGoneBanner />
			) : null}
			{shownNotStarted ? (
				<CloudWorkspaceNotStartedBanner
					error={shownNotStarted.error}
					retrying={shownNotStarted.retrying}
				/>
			) : null}
		</div>
	);
}
