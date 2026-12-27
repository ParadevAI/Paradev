import { Trans } from "@lingui/react/macro";
import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import type { PortForward } from "shared/types";
import { WorkspacePortRow } from "../WorkspacePortRow";
import { WorkspaceStaleForwardRow } from "../WorkspaceStaleForwardRow";

interface WorkspacePortsListProps {
	ports: DashboardSidebarPort[];
	stale: PortForward[];
	onNavigate: () => void;
}

export function WorkspacePortsList({
	ports,
	stale,
	onNavigate,
}: WorkspacePortsListProps) {
	if (ports.length === 0 && stale.length === 0) {
		return (
			<p className="px-3 py-3 text-[11px] text-muted-foreground">
				<Trans>
					No ports yet. Start a server in a terminal in this workspace, then
					click Forward on its port to open it on this computer.
				</Trans>
			</p>
		);
	}
	return (
		<div className="max-h-80 overflow-y-auto p-1">
			{ports.map((port) => (
				<WorkspacePortRow
					key={`${port.terminalId}:${port.port}`}
					port={port}
					onNavigate={onNavigate}
				/>
			))}
			{stale.map((forward) => (
				<WorkspaceStaleForwardRow
					key={forward.id}
					forward={forward}
					onNavigate={onNavigate}
				/>
			))}
		</div>
	);
}
