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

	const showTeam =
		tier === "pro" &&
		current >= 0 &&
		catalog?.[current + 1]?.family === "team" &&
		provider === "autumn";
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
	if (provider !== "autumn" || !catalog?.length) {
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
			<Link
				to="/settings/billing/plans"
				search={showTeam ? { highlight: "team" } : undefined}
			>
				{content}
			</Link>
		</DropdownMenuItem>
	);
}
