"use client";

import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

interface PlanRowProps {
	planLabel: string;
	planHint: string | null;
	seatHint: string | null;
	children?: ReactNode;
}

export function PlanRow({
	planLabel,
	planHint,
	seatHint,
	children,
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
			{children && <div className="shrink-0">{children}</div>}
		</div>
	);
}
