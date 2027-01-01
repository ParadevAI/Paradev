import type {
	HostWorkspaceItem,
	HostWorkspacesCacheOps,
} from "@/hooks/useHostWorkspaces";
import {
	type LaunchTabs,
	savedTab,
} from "@/screens/(authenticated)/stores/lastSessionTabStore/utils/launchTab";

/** The chat this workspace opens on, when its last tab was one and its computer can be reached. */
export function rememberedChat(
	tabs: LaunchTabs,
	workspace: Pick<HostWorkspaceItem, "id" | "hostId" | "organizationId">,
	resolveHostUrl: HostWorkspacesCacheOps["resolveHostUrl"],
) {
	const tab = savedTab(tabs, workspace.id);
	if (tab?.kind !== "chat") return null;
	const hostUrl = resolveHostUrl(workspace.hostId);
	if (!hostUrl) return null;
	return {
		sessionId: tab.terminalId,
		host: {
			organizationId: workspace.organizationId,
			machineId: workspace.hostId,
		},
		hostUrl,
	};
}
