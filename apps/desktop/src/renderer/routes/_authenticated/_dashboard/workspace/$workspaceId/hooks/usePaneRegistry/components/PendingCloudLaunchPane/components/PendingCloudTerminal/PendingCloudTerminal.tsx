import { Trans } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { provisioningSince } from "renderer/routes/_authenticated/_dashboard/utils/provisioningSince";
import { ElapsedTime } from "renderer/routes/_authenticated/_dashboard/workspace/components/ElapsedTime";
import { cloudLaunchAgentLabel } from "renderer/stores/workspace-creates/pendingCloudLaunch";
import type { PendingCloudLaunchPaneData } from "../../../../../../types";

export function PendingCloudTerminal({
	data,
	workspaceId,
	failure,
}: {
	data: PendingCloudLaunchPaneData;
	workspaceId: string;
	failure?: { busy: boolean; onRetry: () => void; onOpenTerminal: () => void };
}) {
	const [since] = useState(() => provisioningSince(workspaceId));
	const agentLabel = cloudLaunchAgentLabel(data.agentId);
	return (
		<div className="flex h-full w-full items-center justify-center p-6">
			<div
				className="flex w-full max-w-sm flex-col items-start gap-5"
				aria-live="polite"
			>
				{!failure && (
					<SpinningIcon
						icon={Loader2}
						className="size-5 animate-spin text-muted-foreground"
						strokeWidth={1.5}
						aria-hidden="true"
					/>
				)}
				<div className="flex w-full flex-col gap-1.5">
					<h1 className="text-[15px] font-medium tracking-tight text-foreground">
						{failure ? (
							<Trans>Couldn't start {agentLabel}</Trans>
						) : (
							<Trans>Starting {agentLabel}</Trans>
						)}
					</h1>
					{!failure && (
						<p className="text-[13px] leading-relaxed text-muted-foreground">
							<Trans>
								Its terminal opens here when the cloud workspace starts it.
							</Trans>
						</p>
					)}
					{data.launchPrompt && (
						<p className="line-clamp-3 select-text cursor-text whitespace-pre-wrap border-l-2 border-border pl-3 text-[13px] leading-relaxed text-muted-foreground">
							{data.launchPrompt}
						</p>
					)}
				</div>
				{failure ? (
					<div className="flex gap-2">
						<Button size="sm" disabled={failure.busy} onClick={failure.onRetry}>
							<Trans>Retry</Trans>
						</Button>
						<Button
							size="sm"
							variant="secondary"
							disabled={failure.busy}
							onClick={failure.onOpenTerminal}
						>
							<Trans>Open Terminal</Trans>
						</Button>
					</div>
				) : (
					<ElapsedTime since={since} />
				)}
			</div>
		</div>
	);
}
