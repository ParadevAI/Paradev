import { useLingui } from "@lingui/react/macro";
import {
	BillingDetails as BillingDetailsBlock,
	type BillingDetailsData,
	type BillingPortalFlow,
} from "@superset/ui/billing-details";
import { toast } from "@superset/ui/sonner";
import { useEffect, useState } from "react";
import stripeLinkIcon from "renderer/assets/stripe-link.png";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { CARD_BRAND_ICONS } from "../../constants";

export function BillingDetails() {
	const { t } = useLingui();
	const [details, setDetails] = useState<BillingDetailsData | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [openingPortal, setOpeningPortal] = useState<string | null>(null);
	const openUrl = electronTrpc.external.openUrl.useMutation();

	useEffect(() => {
		apiTrpcClient.billing.details
			.query()
			.then(setDetails)
			.catch(() => {})
			.finally(() => setIsLoading(false));
	}, []);

	const handleEdit = async (flowType: BillingPortalFlow) => {
		setOpeningPortal(flowType);
		try {
			const result = await apiTrpcClient.billing.portal.mutate({ flowType });
			if (result?.url) {
				openUrl.mutate(result.url);
			}
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: t({
							message: "Failed to open the billing portal",
						}),
			);
		} finally {
			setOpeningPortal(null);
		}
	};

	if (isLoading || !details) return null;

	return (
		<BillingDetailsBlock
			details={details}
			onEdit={handleEdit}
			isOpeningPortal={openingPortal !== null}
			linkIconSrc={stripeLinkIcon}
			cardBrandIconSrcs={CARD_BRAND_ICONS}
		/>
	);
}
