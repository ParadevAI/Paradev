"use client";

import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";

interface RestorePlanButtonProps {
	keepPlanLabel: string | null;
	isRestoring: boolean;
	onRestore: () => void;
}

export function RestorePlanButton({
	keepPlanLabel: planLabel,
	isRestoring,
	onRestore,
}: RestorePlanButtonProps) {
	return (
		<Button
			variant="outline"
			size="sm"
			onClick={onRestore}
			disabled={isRestoring}
		>
			{isRestoring ? (
				<Trans>Restoring...</Trans>
			) : planLabel ? (
				<Trans>Keep {planLabel}</Trans>
			) : (
				<Trans>Restore plan</Trans>
			)}
		</Button>
	);
}
