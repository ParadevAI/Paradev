"use client";

import {
	BillingDetails as BillingDetailsBlock,
	type BillingPortalFlow,
} from "@superset/ui/billing-details";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/react";
import { CARD_BRAND_ICONS } from "../../constants";

interface BillingDetailsProps {
	onEdit: (flowType: BillingPortalFlow) => void;
	isOpeningPortal: boolean;
}

export function BillingDetails({
	onEdit,
	isOpeningPortal,
}: BillingDetailsProps) {
	const trpc = useTRPC();
	const { data: details } = useQuery(trpc.billing.details.queryOptions());

	if (!details) return null;

	return (
		<div className="border-t pt-6">
			<BillingDetailsBlock
				details={details}
				onEdit={onEdit}
				isOpeningPortal={isOpeningPortal}
				linkIconSrc="/stripe-link.png"
				cardBrandIconSrcs={CARD_BRAND_ICONS}
			/>
		</div>
	);
}
