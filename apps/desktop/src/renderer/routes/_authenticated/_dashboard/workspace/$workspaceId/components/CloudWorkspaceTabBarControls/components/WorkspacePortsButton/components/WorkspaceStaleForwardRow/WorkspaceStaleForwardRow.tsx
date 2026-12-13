import { Trans, useLingui } from "@lingui/react/macro";
import { CloudPortForwardActions } from "renderer/routes/_authenticated/_dashboard/components/CloudPortForwardActions";
import { usePortOpener } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/usePortOpenActions";
import type { PortForward } from "shared/types";

const SUMMARY_CLASS = "flex min-w-0 flex-1 items-center gap-2 text-left";

interface WorkspaceStaleForwardRowProps {
	forward: PortForward;
	onNavigate: () => void;
}

export function WorkspaceStaleForwardRow({
	forward,
	onNavigate,
}: WorkspaceStaleForwardRowProps) {
	const { t } = useLingui();
	const { openPortUrl } = usePortOpener();
	const localPort = forward.localPort;
	const summary = (
		<>
			<span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40" />
			<span className="w-12 shrink-0 font-mono text-xs tabular-nums">
				{forward.target.remotePort}
			</span>
			<span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
				<Trans>Not detected in the workspace right now</Trans>
			</span>
		</>
	);
	return (
		<div className="flex items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-fill-hover">
			{localPort === null ? (
				<div className={SUMMARY_CLASS}>{summary}</div>
			) : (
				<button
					type="button"
					onClick={() => {
						openPortUrl(
							forward.target.workspaceId,
							`http://localhost:${localPort}`,
						);
						onNavigate();
					}}
					aria-label={t({ message: `Open localhost:${localPort}` })}
					className={`${SUMMARY_CLASS} rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring`}
				>
					{summary}
					<span className="shrink-0 font-mono text-[11px] text-muted-foreground">
						{`localhost:${localPort}`}
					</span>
				</button>
			)}
			<CloudPortForwardActions
				port={{
					port: forward.target.remotePort,
					hostUrl: forward.target.hostUrl,
					workspaceId: forward.target.workspaceId,
				}}
				forward={forward}
			/>
		</div>
	);
}
