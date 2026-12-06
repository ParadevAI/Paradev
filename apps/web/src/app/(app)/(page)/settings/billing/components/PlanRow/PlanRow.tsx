"use client";

import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import type { ReactNode } from "react";

interface PlanRowProps {
	planLabel: string;
	planHint: string | null;
	seatHint: string | null;
	isOwner: boolean;
	/** Restore plan, or Keep the current plan, when it cancels or switches. */
	restore: {
		visible: boolean;
		isSwitching: boolean;
		isRestoring: boolean;
		onRestore: () => void;
	};
	/** What the row offers otherwise. */
	action: ReactNode;
}

export function PlanRow({
	planLabel,
	planHint,
	seatHint,
	isOwner,
	restore,
	action,
}: PlanRowProps) {
	return (
		<div className="flex items-center justify-between gap-8 border-t pt-6">
			<div className="min-w-0">
				<div className="text-sm font-medium">
					<Trans>{planLabel} plan</Trans>
				</div>
				{planHint && (
					<div className="mt-1 text-sm text-muted-foreground">{planHint}</div>
				)}
				{seatHint && (
					<div className="mt-1 text-sm text-muted-foreground">{seatHint}</div>
				)}
			</div>
			{restore.visible
				? isOwner && (
						<div className="shrink-0">
							<Button
								variant="outline"
								size="sm"
								onClick={restore.onRestore}
								disabled={restore.isRestoring}
							>
								{restore.isRestoring ? (
									<Trans>Restoring...</Trans>
								) : restore.isSwitching ? (
									<Trans>Keep {planLabel}</Trans>
								) : (
									<Trans>Restore plan</Trans>
								)}
							</Button>
						</div>
					)
				: action && <div className="shrink-0">{action}</div>}
		</div>
	);
}
