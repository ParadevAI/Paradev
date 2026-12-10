import { Trans, useLingui } from "@lingui/react/macro";
import { HEADER_ICON_BUTTON_CLASS } from "@superset/ui/lib/header-controls";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { useDashboardSidebarWorkspacePorts } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/providers/DashboardSidebarPortsProvider";
import { useExplicitForwards } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/providers/PortForwardsProvider";
import { PortsCountIcon } from "renderer/routes/_authenticated/_dashboard/components/PortsCountIcon";
import { portForwardId } from "shared/types";
import { WorkspacePortsList } from "./components/WorkspacePortsList";
import { useNewPortForwardPrompt } from "./hooks/useNewPortForwardPrompt";

interface WorkspacePortsButtonProps {
	workspaceId: string;
}

export function WorkspacePortsButton({
	workspaceId,
}: WorkspacePortsButtonProps) {
	const { t } = useLingui();
	const ports = useDashboardSidebarWorkspacePorts(workspaceId)?.ports ?? [];
	const detected = new Set(
		ports.map((port) =>
			portForwardId({
				hostUrl: port.hostUrl,
				workspaceId: port.workspaceId,
				remotePort: port.port,
			}),
		),
	);
	const stale = useExplicitForwards(workspaceId).filter(
		(forward) => !detected.has(forward.id),
	);
	const totalPortCount = ports.length;
	const [open, setOpen] = useState(false);
	useNewPortForwardPrompt({
		workspaceId,
		ports,
		showPorts: () => setOpen(true),
	});

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Tooltip delayDuration={300}>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>
						<button
							type="button"
							aria-label={t({ message: `Ports: ${totalPortCount} live` })}
							className={cn(
								"no-drag data-[state=open]:bg-fill-hover data-[state=open]:text-foreground",
								HEADER_ICON_BUTTON_CLASS,
							)}
						>
							<PortsCountIcon count={totalPortCount} />
						</button>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent side="bottom">
					<p className="text-xs">
						<Trans>Forward ports to this computer</Trans>
					</p>
				</TooltipContent>
			</Tooltip>
			<PopoverContent align="end" sideOffset={6} className="w-80 p-0">
				<div className="flex flex-col gap-0.5 border-b px-3 py-2">
					<span className="text-xs font-medium">
						<Trans>Ports on this computer</Trans>
					</span>
					<span className="text-[11px] text-muted-foreground">
						<Trans>Only you. Teammates forward their own.</Trans>
					</span>
				</div>
				<WorkspacePortsList ports={ports} stale={stale} />
			</PopoverContent>
		</Popover>
	);
}
