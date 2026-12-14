import { Trans } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CloudOff, RefreshCw } from "lucide-react";

interface WorkspaceLoadStalledStateProps {
	workspaceId: string;
	isRetrying: boolean;
	onRetry: () => void;
}

export function WorkspaceLoadStalledState({
	workspaceId,
	isRetrying,
	onRetry,
}: WorkspaceLoadStalledStateProps) {
	return (
		<div className="flex h-full w-full items-center justify-center p-6">
			<div
				role="alert"
				className="flex w-full max-w-sm flex-col items-start gap-5"
			>
				<CloudOff
					className="size-5 text-muted-foreground"
					strokeWidth={1.5}
					aria-hidden="true"
				/>
				<div className="flex flex-col gap-1.5">
					<h1 className="text-[15px] font-medium tracking-tight text-foreground">
						<Trans>Can't load this workspace</Trans>
					</h1>
					<p className="select-text cursor-text text-[13px] leading-relaxed text-muted-foreground">
						<Trans>
							Paradev can't find which device has this workspace. Check your
							internet connection, then try again.
						</Trans>
					</p>
				</div>
				<div className="flex w-full items-center gap-2 rounded-md border border-border/60 bg-muted/30 px-2.5 py-1.5">
					<span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">
						<Trans>ID</Trans>
					</span>
					<code className="min-w-0 select-text truncate font-mono text-[11px] text-muted-foreground">
						{workspaceId}
					</code>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						size="sm"
						variant="secondary"
						className="h-7 gap-1.5 px-2.5 text-[13px] font-medium"
						disabled={isRetrying}
						onClick={onRetry}
					>
						<SpinningIcon
							icon={RefreshCw}
							className={cn("size-3.5", isRetrying && "animate-spin")}
							strokeWidth={2}
							aria-hidden="true"
						/>
						{isRetrying ? <Trans>Retrying…</Trans> : <Trans>Retry</Trans>}
					</Button>
					<Button
						asChild
						size="sm"
						variant="ghost"
						className="h-7 gap-1.5 px-2 text-[13px] font-medium text-foreground hover:bg-muted/60"
					>
						<Link to="/workspaces">
							<Trans>Browse workspaces</Trans>
							<ArrowRight
								className="size-3.5"
								strokeWidth={2}
								aria-hidden="true"
							/>
						</Link>
					</Button>
				</div>
			</div>
		</div>
	);
}
