import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { AlertCircle } from "lucide-react";
import { useDeleteWorkspaceIntent } from "renderer/stores/delete-workspace-intent";

export function CloudWorkspaceFailedNotice({
	failed,
	workspaceId,
	workspaceName,
}: {
	failed: boolean;
	workspaceId: string;
	workspaceName: string;
}) {
	const { t } = useLingui();
	return (
		<div
			role="alert"
			className="flex flex-col items-start gap-2 py-1 text-sm text-foreground/70"
		>
			<span className="flex items-center gap-1.5 font-medium text-destructive">
				<AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
				<Trans>Couldn't start cloud workspace</Trans>
			</span>
			<p className="select-text cursor-text">
				{failed ? (
					<Trans>
						Provisioning failed and the sandbox was torn down. Nothing is
						running, and this workspace can't be opened. Create a new one to try
						again.
					</Trans>
				) : (
					<Trans>
						This is taking longer than usual. The sandbox may still be pulling
						its image. It keeps going whether this window is open or not.
					</Trans>
				)}
			</p>
			<Button
				size="sm"
				variant="outline"
				onClick={() =>
					useDeleteWorkspaceIntent.getState().request({
						workspaceId,
						workspaceName:
							workspaceName || t({ message: "Untitled workspace" }),
					})
				}
			>
				<Trans>Remove workspace</Trans>
			</Button>
		</div>
	);
}
