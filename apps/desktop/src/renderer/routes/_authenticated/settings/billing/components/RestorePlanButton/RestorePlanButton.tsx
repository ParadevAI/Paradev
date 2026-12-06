import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";

interface RestorePlanButtonProps {
	planName: string | null;
	isRestoring: boolean;
	onRestore: () => void;
}

export function RestorePlanButton({
	planName,
	isRestoring,
	onRestore,
}: RestorePlanButtonProps) {
	return (
		<Button
			variant="ghost"
			size="sm"
			onClick={onRestore}
			disabled={isRestoring}
			className="text-primary"
		>
			{isRestoring ? (
				<Trans>Restoring...</Trans>
			) : planName ? (
				<Trans>Keep {planName}</Trans>
			) : (
				<Trans>Restore plan</Trans>
			)}
		</Button>
	);
}
