import { useNavigate } from "@tanstack/react-router";
import { useHostPdevUsage } from "renderer/hooks/host-service/useHostAgentRouter";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { isManagedAgent } from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { useSettings } from "renderer/stores/settings";
import { pdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { QUOTA_AGENT_ORDER } from "renderer/utils/usage/quotaAgentLabels";
import { RailUsageRing } from "./components/RailUsageRing";
import { selectRailUsage } from "./utils/selectRailUsage";

export function RailUsage() {
	const navigate = useNavigate();
	const { activeHostUrl } = useLocalHostService();
	const isShown = useSettings((s) => s.showRailUsage);
	const preferences = useSettings((s) => s.railUsage);
	const { hiddenProviders } = preferences;
	const hasVisibleProvider =
		isShown &&
		QUOTA_AGENT_ORDER.some((agent) => !hiddenProviders.includes(agent));
	const { accounts } = useAgentAccounts(
		hasVisibleProvider ? activeHostUrl : null,
	);
	const showsPdev =
		useIsAgentPresetEnabled()("pdev") && !hiddenProviders.includes("pdev");
	const pdev = useHostPdevUsage(isShown && showsPdev ? activeHostUrl : null);
	if (!isShown) return null;
	const entries = selectRailUsage(
		accounts,
		showsPdev && pdev.data ? pdevUsageAccount(pdev.data) : null,
		preferences,
	);

	return entries.map((entry) => (
		<RailUsageRing
			key={`${entry.account.agent}:${entry.account.accountKey}`}
			entry={entry}
			onOpen={() => {
				const { agent, accountKey } = entry.account;
				if (agent === "pdev")
					return navigate({ to: "/settings/usage", search: {} });
				return isManagedAgent(agent)
					? navigate({ to: "/settings/agents", search: { accountKey } })
					: navigate({ to: "/settings/usage", search: { agent, accountKey } });
			}}
		/>
	));
}
