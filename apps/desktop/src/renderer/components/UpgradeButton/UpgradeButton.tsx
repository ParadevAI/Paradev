import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import { Link } from "@tanstack/react-router";
import type { UpgradeAction } from "renderer/hooks/useUpgradeAction";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useSetSettingsSearchQuery } from "renderer/stores/settings-state";

interface UpgradeButtonProps {
	action: UpgradeAction | null;
	onLeave?: () => void;
}

export function UpgradeButton({ action, onLeave }: UpgradeButtonProps) {
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const setSearchQuery = useSetSettingsSearchQuery();

	if (!action || action.kind === "ask-owner") return null;
	if (action.kind === "contact") {
		return (
			<Button
				className="shrink-0"
				onClick={() => openUrl.mutate(`mailto:${COMPANY.SALES_EMAIL}`)}
				size="sm"
			>
				<Trans>Contact sales</Trans>
			</Button>
		);
	}
	const planName = action.kind === "upgrade" ? action.planName : null;
	const label =
		action.kind === "manage" ? (
			<Trans>Manage plan</Trans>
		) : planName ? (
			<Trans>Upgrade to {planName}</Trans>
		) : (
			<Trans>Upgrade your plan</Trans>
		);
	if (action.kind === "upgrade" && !action.inApp) {
		return (
			<Button
				className="shrink-0"
				onClick={() => openUrl.mutate(`${COMPANY.MARKETING_URL}/pricing`)}
				size="sm"
			>
				{label}
			</Button>
		);
	}
	return (
		<Button asChild className="shrink-0" size="sm">
			<Link
				onClick={() => {
					setSearchQuery("");
					onLeave?.();
				}}
				to={
					action.kind === "manage"
						? "/settings/billing"
						: "/settings/billing/plans"
				}
			>
				{label}
			</Link>
		</Button>
	);
}
