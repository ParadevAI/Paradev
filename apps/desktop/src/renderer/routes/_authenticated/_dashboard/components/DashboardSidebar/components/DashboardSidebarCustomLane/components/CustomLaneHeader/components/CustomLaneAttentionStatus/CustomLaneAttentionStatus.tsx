import { StatusIndicator } from "renderer/screens/main/components/StatusIndicator";
import { getHighestPriorityStatus } from "shared/tabs-types";
import { useSidebarWorkspaceStatuses } from "../../../../../../providers/DashboardSidebarWorkspaceStatusProvider";
import type { DashboardSidebarCustomLaneItem } from "../../../../../../types";
import { getProjectChildrenWorkspaces } from "../../../../../../utils/projectChildren";

interface CustomLaneAttentionStatusProps {
	items: DashboardSidebarCustomLaneItem[];
}

/**
 * One indicator for a collapsed lane: the most urgent status of the
 * workspaces inside that wait for the user. A working agent does not count.
 */
export function CustomLaneAttentionStatus({
	items,
}: CustomLaneAttentionStatusProps) {
	const statuses = useSidebarWorkspaceStatuses();
	const status = getHighestPriorityStatus(
		items
			.flatMap((item) =>
				item.type === "workspace"
					? [item.workspace]
					: getProjectChildrenWorkspaces(item.project.children),
			)
			.map((workspace) => statuses.get(workspace.id)?.status ?? undefined)
			.filter((status) => status !== "working"),
	);
	return status ? <StatusIndicator status={status} /> : null;
}
