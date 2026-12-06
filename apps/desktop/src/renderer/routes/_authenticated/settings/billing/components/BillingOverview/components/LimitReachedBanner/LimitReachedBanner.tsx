import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	type LimitAction,
	LimitReachedMessage,
} from "@superset/ui/cloud-usage-page";
import { LuTriangleAlert } from "react-icons/lu";

interface LimitReachedBannerProps {
	resetsAt: string | null;
	isOwner: boolean;
	action: LimitAction;
	isBusy: boolean;
	onAction: () => void;
}

export function LimitReachedBanner({
	resetsAt,
	isOwner,
	action,
	isBusy,
	onAction,
}: LimitReachedBannerProps) {
	const planName = action?.kind === "upgrade" ? action.planName : "";
	return (
		<div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground/85 select-text cursor-text">
			<div className="flex min-w-[240px] flex-1 items-start gap-2">
				<LuTriangleAlert
					className="mt-0.5 size-3.5 shrink-0 text-warning"
					aria-hidden="true"
				/>
				<LimitReachedMessage
					resetsAt={resetsAt}
					isOwner={isOwner}
					action={action}
				/>
			</div>
			{isOwner && action && (
				<Button
					variant="outline"
					size="sm"
					className="ml-auto h-7 shrink-0 border-warning/40 bg-warning/10 px-2.5 text-xs text-warning hover:bg-warning/20"
					disabled={isBusy}
					onClick={onAction}
				>
					{action.kind === "buy" ? (
						<Trans>Buy credits</Trans>
					) : (
						<Trans>Upgrade to {planName}</Trans>
					)}
				</Button>
			)}
		</div>
	);
}
