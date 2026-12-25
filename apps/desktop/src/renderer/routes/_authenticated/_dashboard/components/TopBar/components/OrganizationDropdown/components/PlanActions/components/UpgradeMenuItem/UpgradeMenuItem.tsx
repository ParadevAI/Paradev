import { Trans } from "@lingui/react/macro";
import type { PlanFamily } from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { Link } from "@tanstack/react-router";
import { HiOutlineArrowUpCircle, HiOutlineEnvelope } from "react-icons/hi2";
import { electronTrpc } from "renderer/lib/electron-trpc";

interface UpgradeMenuItemProps {
	tier: string | null;
	provider: "stripe" | "autumn" | undefined;
	catalog: Pick<PlanFamily, "family" | "name">[] | undefined;
}

export function UpgradeMenuItem({
	tier,
	provider,
	catalog,
}: UpgradeMenuItemProps) {
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const current = catalog?.findIndex((family) => family.family === tier) ?? -1;
	const planName =
		tier === "free"
			? catalog?.[0]?.name
			: current >= 0
				? catalog?.[current + 1]?.name
				: undefined;
	if (tier === "enterprise" || (current >= 0 && !planName)) {
		return (
			<DropdownMenuItem
				onSelect={() => openUrl.mutate(`mailto:${COMPANY.SALES_EMAIL}`)}
			>
				<HiOutlineEnvelope />
				<Trans>Contact sales</Trans>
			</DropdownMenuItem>
		);
	}

	const content = (
		<>
			<HiOutlineArrowUpCircle className="text-highlight" />
			{planName ? (
				<Trans>Upgrade to {planName}</Trans>
			) : (
				<Trans>Upgrade your plan</Trans>
			)}
		</>
	);
	const className =
		"bg-highlight/10 text-highlight focus:bg-highlight/20 focus:text-highlight";
	if (provider === "stripe") {
		return (
			<DropdownMenuItem
				className={className}
				onSelect={() => openUrl.mutate(`${COMPANY.MARKETING_URL}/pricing`)}
			>
				{content}
			</DropdownMenuItem>
		);
	}
	return (
		<DropdownMenuItem asChild className={className}>
			<Link to="/settings/billing/plans">{content}</Link>
		</DropdownMenuItem>
	);
}
