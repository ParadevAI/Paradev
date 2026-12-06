import { Trans } from "@lingui/react/macro";
import { CreditCard } from "lucide-react";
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

	const name = paymentMethod.last4 ? (
		<Trans>
			{capitalizeFirst(paymentMethod.brand)} ending in {paymentMethod.last4}
		</Trans>
	) : (
		capitalizeFirst(paymentMethod.brand)
	);

	if (paymentMethod.type === "card") {
		return (
			<span className="inline-flex items-center gap-1.5">
				<CreditCard aria-hidden className="h-4 w-4" />
				<span>{name}</span>
			</span>
		);
	}

	return <span>{name}</span>;
}
