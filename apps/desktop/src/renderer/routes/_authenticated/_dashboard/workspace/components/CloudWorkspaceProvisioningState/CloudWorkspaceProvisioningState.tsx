import { Trans, useLingui } from "@lingui/react/macro";
import { Cloud } from "lucide-react";
import { useState } from "react";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import { provisioningSince } from "renderer/routes/_authenticated/_dashboard/utils/provisioningSince";
import {
	CLOUD_START_STUCK_AFTER_SECONDS,
	useElapsedAtLeast,
} from "../../hooks/useElapsedSeconds";
import { CloudWorkspaceFailedNotice } from "../CloudWorkspaceFailedNotice";
import { ElapsedTime } from "../ElapsedTime";

interface CloudWorkspaceProvisioningStateProps {
	workspaceId: string;
	name: string;
	status: CloudWorkspaceRow["status"];
}

/**
 * A cloud workspace while its sandbox is being made, or after that failed.
 * The route navigates here the moment the row exists, so this screen — not a
 * toast — is where the wait is visible.
 */
export function CloudWorkspaceProvisioningState({
	workspaceId,
	name,
	status,
}: CloudWorkspaceProvisioningStateProps) {
	const { t } = useLingui();
	const [since] = useState(() => provisioningSince(workspaceId));
	const stuck = useElapsedAtLeast(since, CLOUD_START_STUCK_AFTER_SECONDS);

	if (status === "failed") {
		return (
			<div className="flex h-full w-full items-center justify-center p-6">
				<div className="w-full max-w-sm">
					<CloudWorkspaceFailedNotice
						failed
						workspaceId={workspaceId}
						workspaceName={name}
					/>
				</div>
			</div>
		);
	}

	return (
		<div className="flex h-full w-full items-center justify-center p-6">
			<div
				className="flex w-full max-w-sm flex-col items-start gap-5"
				aria-live="polite"
			>
				<Cloud
					className="size-5 text-muted-foreground"
					strokeWidth={1.5}
					aria-hidden="true"
				/>

				<div className="flex flex-col gap-1.5">
					<h1 className="text-[15px] font-medium tracking-tight text-foreground">
						<Trans>Starting cloud workspace</Trans>
					</h1>
					<p className="truncate text-[13px] leading-relaxed text-muted-foreground">
						{name ||
							t({
								message: "Untitled workspace",
							})}
					</p>
				</div>

				<ElapsedTime since={since} />

				{stuck && (
					<div className="flex w-full flex-col gap-2 border-t border-border/60 pt-4 animate-in fade-in slide-in-from-bottom-1 duration-500">
						<p className="select-text cursor-text text-[12px] leading-relaxed text-muted-foreground">
							<Trans>
								This is taking longer than usual. The sandbox may still be
								pulling its image. It keeps going whether this window is open or
								not.
							</Trans>
						</p>
					</div>
				)}
			</div>
		</div>
	);
}
