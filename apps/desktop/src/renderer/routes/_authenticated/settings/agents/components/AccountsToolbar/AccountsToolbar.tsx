import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuEye, LuEyeOff, LuRefreshCw, LuTriangleAlert } from "react-icons/lu";
import { useUsageEmails } from "../../hooks/useUsageEmails";

export function AccountsToolbar({
	isBusy,
	loadFailed = false,
	onRefresh,
}: {
	isBusy: boolean;
	loadFailed?: boolean;
	onRefresh: () => void;
}) {
	const { t } = useLingui();
	const { hideEmails, toggleEmails } = useUsageEmails();
	return (
		<div className="flex items-center gap-1">
			{loadFailed ? (
				<output className="mr-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
					<LuTriangleAlert className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
					<Trans>Can't load your Paradev accounts right now.</Trans>
				</output>
			) : (
				<span className="mr-1 text-[10px] text-muted-foreground">
					<Trans>Official quota · refreshes every 5 min</Trans>
				</span>
			)}
			<Button
				variant="ghost"
				size="sm"
				className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground"
				aria-pressed={hideEmails}
				onClick={toggleEmails}
			>
				{hideEmails ? (
					<LuEye className="size-3" />
				) : (
					<LuEyeOff className="size-3" />
				)}
				{hideEmails ? <Trans>Show emails</Trans> : <Trans>Hide emails</Trans>}
			</Button>
			<Button
				variant={loadFailed ? "outline" : "ghost"}
				size={loadFailed ? "sm" : "icon"}
				className={loadFailed ? "h-6 gap-1.5 px-2 text-[11px]" : "size-6"}
				disabled={isBusy}
				aria-label={loadFailed ? undefined : t({ message: "Refresh" })}
				onClick={onRefresh}
			>
				<SpinningIcon
					icon={LuRefreshCw}
					className={cn("size-3", isBusy && "animate-spin")}
				/>
				{loadFailed && <Trans>Retry</Trans>}
			</Button>
		</div>
	);
}
