import { Trans, useLingui } from "@lingui/react/macro";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { recordUpgradeIntent, useUpgrade } from "@/lib/upgrade";
import { SetupNotice } from "../SetupNotice";

export function EnvironmentLimitNotice({
	used,
	limit,
}: {
	used: number;
	limit: number;
}) {
	const { t } = useLingui();
	const { canManagePlan, isResolved, openBillingSettings } = useUpgrade();

	useEffect(() => {
		if (isResolved && !canManagePlan) recordUpgradeIntent("cloud-workspaces");
	}, [isResolved, canManagePlan]);

	const action = canManagePlan ? (
		<Button
			className="h-auto min-h-9 py-1 sm:h-auto"
			size="sm"
			variant="secondary"
			onPress={openBillingSettings}
		>
			<Text>
				<Trans>Manage plan</Trans>
			</Text>
		</Button>
	) : null;

	return limit === 0 ? (
		<SetupNotice
			title={t({ message: "Not included in your plan" })}
			message={t({
				message: "Cloud environments are not included in your plan.",
			})}
		>
			{action}
		</SetupNotice>
	) : (
		<SetupNotice
			title={t({ message: "Environment limit reached" })}
			message={t({
				message: "Your organization reached its environment limit.",
			})}
			detail={t({ message: `${used} of ${limit} environments` })}
		>
			{action}
		</SetupNotice>
	);
}
