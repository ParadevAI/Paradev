import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Pause } from "lucide-react";

export function QueuePausedBar({
	actionable,
	reason,
	onClear,
	onResume,
}: {
	actionable: boolean;
	reason: "limit" | "shutdown" | "recovery" | "interrupt";
	onClear: () => void;
	onResume: () => void;
}) {
	return (
		<div className="@container text-muted-foreground text-xs">
			<div className="flex flex-col py-0.5 pl-2 @sm:flex-row @sm:items-center @sm:gap-2">
				<div className="flex min-h-6 min-w-0 flex-1 items-start gap-1.5 py-1">
					<Pause className="mt-px size-3.5 shrink-0" />
					<span className="min-w-0">
						{reason === "limit" ? (
							<Trans>Queue paused by the usage limit</Trans>
						) : reason === "recovery" ? (
							<Trans>Queue paused</Trans>
						) : reason === "shutdown" ? (
							<Trans>Queue paused when Paradev closed</Trans>
						) : (
							<Trans>Queue paused because you interrupted</Trans>
						)}
					</span>
				</div>
				<div className="flex min-w-0 flex-wrap items-center pl-3.5 @sm:shrink-0 @sm:pl-0">
					<Button
						className="h-6 px-1.5 font-medium text-foreground text-xs"
						onClick={onResume}
						size="sm"
						variant="ghost"
					>
						<Trans>Resume</Trans>
					</Button>
					{actionable && (
						<Button
							className="h-6 px-1.5 font-normal text-muted-foreground text-xs hover:text-foreground"
							onClick={onClear}
							size="sm"
							variant="ghost"
						>
							<Trans>Clear all</Trans>
						</Button>
					)}
				</div>
			</div>
		</div>
	);
}
