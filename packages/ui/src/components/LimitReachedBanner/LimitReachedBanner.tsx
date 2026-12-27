"use client";

import { Trans } from "@lingui/react/macro";
import {
	type LimitAction,
	LimitReachedMessage,
} from "../CloudUsagePage/components/LimitReachedMessage";
import { Button } from "../ui/button";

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
		<div className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
			<p className="text-sm">
				<LimitReachedMessage
					resetsAt={resetsAt}
					isOwner={isOwner}
					action={action}
				/>
			</p>
			{isOwner && action && (
				<Button
					size="sm"
					variant="outline"
					className="shrink-0"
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
