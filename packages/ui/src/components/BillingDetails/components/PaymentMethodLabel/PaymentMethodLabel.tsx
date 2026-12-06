import { Trans } from "@lingui/react/macro";
import type { BillingDetailsData } from "../../types";

function capitalizeFirst(str: string) {
	return str.charAt(0).toUpperCase() + str.slice(1);
}

interface PaymentMethodLabelProps {
	paymentMethod: NonNullable<BillingDetailsData["paymentMethod"]>;
	linkIconSrc: string;
}

export function PaymentMethodLabel({
	paymentMethod,
	linkIconSrc,
}: PaymentMethodLabelProps) {
	"use no memo";
	if (paymentMethod.type === "link") {
		return (
			<span className="inline-flex items-center gap-1.5">
				<img src={linkIconSrc} alt="Link" className="h-4 w-4 rounded-sm" />
				<span>
					<Trans>Link by Stripe</Trans>
				</span>
			</span>
		);
	}

	if (paymentMethod.last4) {
		return (
			<span>
				<Trans>
					{capitalizeFirst(paymentMethod.brand)} ending in {paymentMethod.last4}
				</Trans>
			</span>
		);
	}

	return <span>{capitalizeFirst(paymentMethod.brand)}</span>;
}
