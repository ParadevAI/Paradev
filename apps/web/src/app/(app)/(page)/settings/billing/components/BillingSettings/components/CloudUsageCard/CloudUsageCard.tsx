"use client";

import { Trans } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import { PaymentMethodLabel } from "@superset/ui/billing-details";
import { BillingUsageCard, CreditBalance } from "@superset/ui/cloud-usage-page";
import { PageLink } from "@superset/ui/page-link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useTRPC } from "@/trpc/react";
import { CARD_BRAND_ICONS } from "../../constants";

interface CloudUsageCardProps {
	organizationId: string | null;
	canBuy: boolean;
	isBuyOpen: boolean;
	onBuyOpenChange: (open: boolean) => void;
	onEditPaymentMethod: () => void;
	showUsageLink: boolean;
}

export function CloudUsageCard({
	organizationId,
	canBuy,
	isBuyOpen,
	onBuyOpenChange,
	onEditPaymentMethod,
	showUsageLink,
}: CloudUsageCardProps) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { data: usage } = useQuery(trpc.billing.cloudUsage.queryOptions());
	const { data: periods } = useQuery(
		trpc.cloud.periods.list.queryOptions({ limit: 1 }),
	);
	const { data: details } = useQuery({
		...trpc.billing.details.queryOptions(),
		enabled: canBuy,
	});
	if (!usage) return null;

	return (
		<div className="space-y-3 border-t pt-6 empty:hidden">
			<BillingUsageCard
				period={periods?.items[0]}
				ratePerGbHour={periods?.ratePerGbHour ?? null}
				link={
					showUsageLink && (
						<PageLink>
							<Link href="/settings/cloud-usage">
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
								linkIconSrc="/stripe-link.png"
								cardBrandIconSrcs={CARD_BRAND_ICONS}
							/>
						)
					}
					onEditPaymentMethod={onEditPaymentMethod}
					quote={(usd) =>
						queryClient.fetchQuery(
							trpc.billing.creditQuote.queryOptions({ usd }),
						)
					}
					canBuy={canBuy}
					isBuyOpen={isBuyOpen}
					onBuyOpenChange={onBuyOpenChange}
					post={(path, body) =>
						authClient.$fetch(path, { method: "POST", body, throw: true })
					}
					refresh={() =>
						Promise.all([
							queryClient.invalidateQueries({
								queryKey: trpc.billing.cloudUsage.queryKey(),
							}),
							queryClient.invalidateQueries({
								queryKey: trpc.billing.activePlan.queryKey(),
							}),
							queryClient.invalidateQueries({
								queryKey: trpc.cloud.periods.list.queryKey(),
							}),
						])
					}
				/>
			)}
		</div>
	);
}
