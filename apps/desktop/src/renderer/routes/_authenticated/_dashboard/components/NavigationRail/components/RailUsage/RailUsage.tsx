import { useNavigate } from "@tanstack/react-router";
import { useHostPdevUsage } from "renderer/hooks/host-service/useHostAgentRouter";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { useAgentAccountRows } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useAgentAccountRows";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { useSettings } from "renderer/stores/settings";
import { pdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { RailUsageRing } from "./components/RailUsageRing";
import { selectRailUsage } from "./utils/selectRailUsage";

export function RailUsage() {
	const navigate = useNavigate();
	const { activeHostUrl } = useLocalHostService();
	const isShown = useSettings((s) => s.showRailUsage);
	const { accounts } = useAgentAccountRows(isShown ? activeHostUrl : null);
	const showsPdev = useIsAgentPresetEnabled()("pdev");
	const pdev = useHostPdevUsage(isShown && showsPdev ? activeHostUrl : null);
	if (!isShown) return null;
	const entries = selectRailUsage(
		accounts,
		showsPdev && pdev.data ? pdevUsageAccount(pdev.data) : null,
	);

	return entries.map((entry) => (
		<RailUsageRing
			key={entry.account.accountKey}
			entry={entry}
			onOpen={() =>
				navigate({
					to: "/settings/usage",
					search:
						entry.account.agent === "pdev"
							? {}
							: {
									agent: entry.account.agent,
									accountKey: entry.account.accountKey,
								},
				})
			}
		/>
	));
}
