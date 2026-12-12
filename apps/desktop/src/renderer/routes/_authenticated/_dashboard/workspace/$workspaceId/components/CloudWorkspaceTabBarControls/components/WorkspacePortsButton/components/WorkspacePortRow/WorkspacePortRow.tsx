import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { CloudPortForwardActions } from "renderer/routes/_authenticated/_dashboard/components/CloudPortForwardActions";
import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import { usePortOpener } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/usePortOpenActions";
import { usePortForward } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/providers/PortForwardsProvider";
import { PortForwardBusyActions } from "renderer/routes/_authenticated/_dashboard/components/PortForwardBusyActions";

const SUMMARY_CLASS = "flex min-w-0 flex-1 items-center gap-2 text-left";

interface WorkspacePortRowProps {
	port: DashboardSidebarPort;
	onNavigate: () => void;
}

export function WorkspacePortRow({ port, onNavigate }: WorkspacePortRowProps) {
	const { t } = useLingui();
	const forward = usePortForward(port);
	const { openPortUrl } = usePortOpener();
	const status = forward?.status;
	const localPort = forward?.localPort ?? null;
	const name = port.label ?? port.processName;
	const summary = (
		<>
			<span
				className={cn(
					"size-1.5 shrink-0 rounded-full",
					!status && "bg-muted-foreground/40",
					status?.state === "active" && "bg-green-500",
					status?.state === "busy" && "bg-amber-500",
					status?.state === "error" && "bg-red-500",
				)}
			/>
			<span className="w-12 shrink-0 font-mono text-xs tabular-nums">
				{port.port}
			</span>
			<span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
				{name}
			</span>
		</>
	);

	return (
		<div className="rounded-sm px-2 py-1.5 hover:bg-fill-hover">
			<div className="flex items-center gap-2">
				{localPort === null ? (
					<div className={SUMMARY_CLASS}>{summary}</div>
				) : (
					<button
						type="button"
						onClick={() => {
							openPortUrl(port.workspaceId, `http://localhost:${localPort}`);
							onNavigate();
						}}
						aria-label={t({ message: `Open localhost:${localPort}` })}
						className={cn(
							SUMMARY_CLASS,
							"rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
						)}
					>
						{summary}
						<span className="shrink-0 font-mono text-[11px] text-foreground">
							{`localhost:${localPort}`}
						</span>
					</button>
				)}
				<CloudPortForwardActions port={port} forward={forward} />
			</div>
			{localPort !== null && localPort !== port.port && (
				<p className="mt-1 pl-[3.6rem] text-[11px] text-muted-foreground">
					<Trans>
						{port.port} was in use on this computer, so it moved to {localPort}.
					</Trans>
				</p>
			)}
			{status?.state === "busy" && forward && (
				<div className="mt-1 flex flex-wrap items-center gap-2 pl-[3.6rem] text-[11px] text-amber-500">
					<span>
						<Trans>
							localhost:{status.localPort} is in use on this computer.
						</Trans>
					</span>
					<PortForwardBusyActions forward={forward} />
				</div>
			)}
			{status?.state === "error" && (
				<p className="mt-1 truncate pl-[3.6rem] text-[11px] text-red-400">
					{status.message}
				</p>
			)}
		</div>
	);
}
