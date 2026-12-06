import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "../ui/button";
import { DetailRow } from "./components/DetailRow";
import { PaymentMethodLabel } from "./components/PaymentMethodLabel";
import type {
	BillingDetailsData,
	BillingPortalFlow,
	CardBrandIconSrcs,
} from "./types";
import { formatAddress } from "./utils/formatAddress";

interface BillingDetailsProps {
	details: BillingDetailsData;
	/** Opens the Stripe billing portal at this flow. */
	onEdit: (flowType: BillingPortalFlow) => void;
	isOpeningPortal: boolean;
	/** The Stripe Link logo; each app serves its own copy. */
	linkIconSrc: string;
	/** Card brand logos; a brand without one shows the generic card icon. */
	cardBrandIconSrcs: CardBrandIconSrcs;
}

export function BillingDetails({
	details,
	onEdit,
	isOpeningPortal,
	linkIconSrc,
	cardBrandIconSrcs,
}: BillingDetailsProps) {
	const { t } = useLingui();
	const addressStr = formatAddress(details.address);

	return (
		<div>
			<h3 className="text-sm font-medium mb-2">
				<Trans>Billing details</Trans>
			</h3>
			<div>
				<DetailRow
					label={
						details.name ??
						t({
							message: "No name on file",
						})
					}
					hint={
						<>
							{addressStr && <div>{addressStr}</div>}
							{details.email && <div>{details.email}</div>}
						</>
					}
					action={
						<Button
							variant="ghost"
							size="sm"
							onClick={() => onEdit("general")}
							disabled={isOpeningPortal}
						>
							<Trans>Edit</Trans>
						</Button>
					}
				/>
				<DetailRow
					label={t({
						message: "Payment method",
					})}
					hint={
						details.paymentMethod ? (
							<PaymentMethodLabel
								paymentMethod={details.paymentMethod}
								linkIconSrc={linkIconSrc}
								cardBrandIconSrcs={cardBrandIconSrcs}
							/>
						) : (
							t({
								message: "No payment method on file",
							})
						)
					}
					action={
						<Button
							variant="ghost"
							size="sm"
							onClick={() => onEdit("payment_method_update")}
							disabled={isOpeningPortal}
						>
							<Trans>Edit</Trans>
						</Button>
					}
				/>
				<DetailRow
					label={t({ message: "Tax ID" })}
					hint={
						details.taxId
							? `${details.taxId.type.toUpperCase().replace("_", " ")} · ${details.taxId.value}`
							: t({
									message: "No tax identifier on file",
								})
					}
					action={
						<Button
							variant="ghost"
							size="sm"
							onClick={() => onEdit("general")}
							disabled={isOpeningPortal}
						>
							{details.taxId ? <Trans>Edit</Trans> : <Trans>Add tax ID</Trans>}
						</Button>
					}
				/>
			</div>
		</div>
	);
}
