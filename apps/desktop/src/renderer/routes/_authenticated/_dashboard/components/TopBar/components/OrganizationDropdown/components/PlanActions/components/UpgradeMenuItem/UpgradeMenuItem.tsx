import { Trans } from "@lingui/react/macro";
import type { PlanFamily } from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { Link } from "@tanstack/react-router";
import { HiOutlineArrowUpCircle, HiOutlineEnvelope } from "react-icons/hi2";
import { upgradeActionFor } from "renderer/hooks/useUpgradeAction";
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
	const action = upgradeActionFor({
		tier,
		provider,
		catalog,
		isOwner: true,
		isPlanEnding: false,
	});
	const planName = action.kind === "upgrade" ? action.planName : null;
	if (action.kind === "contact") {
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
			<HiOutlineArrowUpCircle />
			{planName ? (
				<Trans>Upgrade to {planName}</Trans>
			) : (
				<Trans>Upgrade your plan</Trans>
			)}
		</>
	);
	if (action.kind === "upgrade" && !action.inApp) {
		return (
			<DropdownMenuItem
				onSelect={() => openUrl.mutate(`${COMPANY.MARKETING_URL}/pricing`)}
			>
				{content}
			</DropdownMenuItem>
		);
	}
	return (
		<DropdownMenuItem asChild>
			<Link to="/settings/billing/plans">{content}</Link>
		</DropdownMenuItem>
	);
}
