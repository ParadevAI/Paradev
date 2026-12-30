import { createContext, type ReactNode, useContext } from "react";
import { getSourcesNotificationStatus } from "renderer/hooks/host-service/useNotificationStatus";
import { useTerminalAgentStatuses } from "renderer/hooks/host-service/useTerminalAgentStatuses";
import type { NotificationSourceInput } from "renderer/stores/notifications";
import type { PaneStatus } from "shared/tabs-types";

export const TabStatuses = createContext<ReadonlyMap<
	string,
	PaneStatus
> | null>(null);

export function WorkspaceTabStatusProvider({
	workspaceId,
	children,
}: {
	workspaceId: string;
	children: ReactNode;
}) {
	const statuses = useTerminalAgentStatuses(workspaceId);
	return (
		<TabStatuses.Provider value={statuses}>{children}</TabStatuses.Provider>
	);
}

export function useTabStatus(sources: Iterable<NotificationSourceInput>) {
	const statuses = useContext(TabStatuses);
	if (!statuses)
		throw new Error("useTabStatus requires WorkspaceTabStatusProvider");
	return getSourcesNotificationStatus(statuses, sources);
}
