import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { Link } from "@tanstack/react-router";
import { HiOutlineCreditCard } from "react-icons/hi2";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

interface PlanMenuItemProps {
	planLabel: string | null;
}

export function PlanMenuItem({ planLabel }: PlanMenuItemProps) {
	const { t } = useLingui();
	const { formatPercent } = useFormat();
	const usageQuery = cloudTrpc.billing.cloudUsage.useQuery(undefined, {
		enabled: planLabel !== null,
		refetchOnMount: "always",
	});
	const usage =
		usageQuery.isFetchedAfterMount && usageQuery.isSuccess
			? usageQuery.data
			: null;
	const included = usage?.includedGbMinutes;
	const percent =
		usage && included != null && included > 0 && usage.usedGbMinutes >= 0
			? formatPercent(usage.usedGbMinutes / included, {
					maximumFractionDigits: 0,
				})
			: null;

	return (
		<DropdownMenuItem asChild>
			<Link to="/settings/billing" aria-busy={usageQuery.isFetching}>
				<HiOutlineCreditCard />
				<span className="truncate">
					{planLabel ? <Trans>{planLabel} plan</Trans> : <Trans>Billing</Trans>}
				</span>
				{planLabel && percent && (
					<span
						className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums"
						title={t({ message: "Cloud usage" })}
					>
						<Trans>{percent} used</Trans>
					</span>
				)}
			</Link>
		</DropdownMenuItem>
	);
}
