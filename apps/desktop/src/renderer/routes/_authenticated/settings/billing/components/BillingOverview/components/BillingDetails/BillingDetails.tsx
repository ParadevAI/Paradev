import {
	BillingDetails as BillingDetailsBlock,
	type BillingPortalFlow,
} from "@superset/ui/billing-details";
import stripeLinkIcon from "renderer/assets/stripe-link.png";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { CARD_BRAND_ICONS } from "../../constants";

interface BillingDetailsProps {
	onEdit: (flowType: BillingPortalFlow) => void;
	isOpeningPortal: boolean;
}

export function BillingDetails({
	onEdit,
	isOpeningPortal,
}: BillingDetailsProps) {
	const { data: details } = cloudTrpc.billing.details.useQuery(undefined);

	if (!details) return null;

	return (
		<div className="border-t pt-6">
			<BillingDetailsBlock
				details={details}
				onEdit={onEdit}
				isOpeningPortal={isOpeningPortal}
				linkIconSrc={stripeLinkIcon}
				cardBrandIconSrcs={CARD_BRAND_ICONS}
			/>
		</div>
	);
}
