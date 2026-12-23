import { Trans } from "@lingui/react/macro";
import { Button } from "../ui/button";

interface PaymentFailedBannerProps {
	isOwner: boolean;
	isOpeningPortal: boolean;
	onUpdatePaymentMethod: () => void;
}

export function PaymentFailedBanner({
	isOwner,
	isOpeningPortal,
	onUpdatePaymentMethod,
}: PaymentFailedBannerProps) {
	return (
		<div className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
			<p className="text-sm">
				<Trans>Your last payment failed.</Trans>
			</p>
			{isOwner && (
				<Button
					size="sm"
					variant="outline"
					className="shrink-0"
					disabled={isOpeningPortal}
					onClick={onUpdatePaymentMethod}
				>
					<Trans>Update payment method</Trans>
				</Button>
			)}
		</div>
	);
}
