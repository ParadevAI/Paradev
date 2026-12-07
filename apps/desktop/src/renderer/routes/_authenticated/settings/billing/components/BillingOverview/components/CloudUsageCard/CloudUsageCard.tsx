import { Trans } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { PaymentMethodLabel } from "@superset/ui/billing-details";
import { BillingUsageCard, CreditBalance } from "@superset/ui/cloud-usage-page";
import { PageLink } from "@superset/ui/page-link";
import { toast } from "@superset/ui/sonner";
import { Link } from "@tanstack/react-router";
import stripeLinkIcon from "renderer/assets/stripe-link.png";
import { useCloudUsageEnabled } from "renderer/hooks/useCloudUsageEnabled";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { CARD_BRAND_ICONS } from "../../constants";

interface CloudUsageCardProps {
	organizationId: string | null;
	canBuy: boolean;
	isBuyOpen: boolean;
	onBuyOpenChange: (open: boolean) => void;
}

export function CloudUsageCard({
	organizationId,
	canBuy,
	isBuyOpen,
	onBuyOpenChange,
}: CloudUsageCardProps) {
	const utils = cloudTrpc.useUtils();
	const { data: usage } = cloudTrpc.billing.cloudUsage.useQuery(undefined);
	const showUsageLink = useCloudUsageEnabled();
	const { data: periods } = cloudTrpc.cloud.periods.list.useQuery({
		limit: 1,
	});
	const { data: details } = cloudTrpc.billing.details.useQuery(undefined, {
		enabled: canBuy,
	});
	const portal = cloudTrpc.billing.portal.useMutation();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	if (!usage) return null;

	return (
		<div className="space-y-3">
			<BillingUsageCard
				period={periods?.items[0]}
				ratePerGbHour={periods?.ratePerGbHour ?? null}
				link={
					showUsageLink && (
						<PageLink>
							<Link to="/settings/cloud-usage">
								<Trans>Cloud usage</Trans>
							</Link>
						</PageLink>
					)
				}
			/>
			{usage.creditsUsd && organizationId && (
				<CreditBalance
					organizationId={organizationId}
					boughtUsd={usage.bought?.remainingUsd ?? 0}
					creditsUsd={usage.creditsUsd}
					paymentMethod={
						details?.paymentMethod && (
							<PaymentMethodLabel
								paymentMethod={details.paymentMethod}
								linkIconSrc={stripeLinkIcon}
								cardBrandIconSrcs={CARD_BRAND_ICONS}
							/>
						)
					}
					onEditPaymentMethod={() =>
						portal
							.mutateAsync({ flowType: "payment_method_update" })
							.then((result) => result?.url && openUrl.mutate(result.url))
							.catch((error) => toast.error(errorMessage(error)))
					}
					quote={(usd) => utils.billing.creditQuote.fetch({ usd })}
					canBuy={canBuy}
					isBuyOpen={isBuyOpen}
					onBuyOpenChange={onBuyOpenChange}
					post={(path, body) =>
						authClient.$fetch(path, { method: "POST", body, throw: true })
					}
					refresh={() =>
						Promise.all([
							utils.billing.cloudUsage.invalidate(),
							utils.billing.activePlan.invalidate(),
							utils.cloud.periods.list.invalidate(),
						])
					}
				/>
			)}
		</div>
	);
}
