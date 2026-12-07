import {
	BillingDetails as BillingDetailsBlock,
	type BillingDetailsData,
	type BillingPortalFlow,
} from "@superset/ui/billing-details";
import stripeLinkIcon from "renderer/assets/stripe-link.png";
import { CARD_BRAND_ICONS } from "../../constants";

interface BillingDetailsProps {
	details: BillingDetailsData;
	onEdit: (flowType: BillingPortalFlow) => void;
	isOpeningPortal: boolean;
}

export function BillingDetails({
	details,
	onEdit,
	isOpeningPortal,
}: BillingDetailsProps) {
	return (
		<BillingDetailsBlock
			details={details}
			onEdit={onEdit}
			isOpeningPortal={isOpeningPortal}
			linkIconSrc={stripeLinkIcon}
			cardBrandIconSrcs={CARD_BRAND_ICONS}
		/>
	);
}
