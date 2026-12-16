import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuEye, LuEyeOff, LuRefreshCw } from "react-icons/lu";
import { useUsageEmails } from "../../hooks/useUsageEmails";

export function AccountsToolbar({
	isBusy,
	onRefresh,
}: {
	isBusy: boolean;
	onRefresh: () => void;
}) {
	const { t } = useLingui();
	const { hideEmails, toggleEmails } = useUsageEmails();
	return (
		<div className="flex items-center gap-1">
			<span className="mr-1 text-[10px] text-muted-foreground">
				<Trans>Official quota · refreshes every 5 min</Trans>
			</span>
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
				variant="ghost"
				size="icon"
				className="size-6"
				disabled={isBusy}
				aria-label={t({ message: "Refresh" })}
				onClick={onRefresh}
			>
				<SpinningIcon
					icon={LuRefreshCw}
					className={cn("size-3", isBusy && "animate-spin")}
				/>
			</Button>
		</div>
	);
}
