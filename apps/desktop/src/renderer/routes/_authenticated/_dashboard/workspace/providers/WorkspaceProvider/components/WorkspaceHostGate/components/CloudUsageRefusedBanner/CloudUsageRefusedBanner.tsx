import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { cloudUsageRefusalSellsCredits } from "@superset/shared/billing";
import { Button } from "@superset/ui/button";
import { PageLink } from "@superset/ui/page-link";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { UpgradeButton } from "renderer/components/UpgradeButton";
import { useUpgradeAction } from "renderer/hooks/useUpgradeAction";
import { CloudUsageBanner } from "../CloudUsageBanner";

export function CloudUsageRefusedBanner({
	workspaceId,
	error,
}: {
	workspaceId: string;
	error: unknown;
}) {
	const { t } = useLingui();
	const upgrade = useUpgradeAction();
	const queryClient = useQueryClient();

	return (
		<CloudUsageBanner
			tone="destructive"
			message={errorMessage(error)}
			actions={
				<>
					{!upgrade || upgrade.kind === "ask-owner" ? (
						<PageLink>
							<Link to="/settings/billing">{t({ message: "Billing" })}</Link>
						</PageLink>
					) : cloudUsageRefusalSellsCredits(error) ? (
						<Button asChild size="sm">
							<Link to="/settings/billing">
								{t({ message: "Buy credits" })}
							</Link>
						</Button>
					) : (
						<UpgradeButton action={upgrade} />
					)}
					<Button
						size="sm"
						variant="ghost"
						onClick={() =>
							queryClient.invalidateQueries({
								queryKey: ["cloud-workspace", "wake", workspaceId],
							})
						}
					>
						{t({ message: "Retry" })}
					</Button>
				</>
			}
		/>
	);
}
