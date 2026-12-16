import { useNavigate } from "@tanstack/react-router";
import { useHostPdevUsage } from "renderer/hooks/host-service/useHostAgentRouter";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { pdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { RailUsageRing } from "./components/RailUsageRing";
import { selectRailUsage } from "./utils/selectRailUsage";

export function RailUsage() {
	const navigate = useNavigate();
	const { activeHostUrl } = useLocalHostService();
	const { accounts } = useAgentAccounts(activeHostUrl);
	const showsPdev = useIsAgentPresetEnabled()("pdev");
	const pdev = useHostPdevUsage(showsPdev ? activeHostUrl : null);
	const entries = selectRailUsage(
		accounts,
		showsPdev && pdev.data ? pdevUsageAccount(pdev.data) : null,
	);

	return entries.map((entry) => (
		<RailUsageRing
			key={`${entry.account.agent}:${entry.account.accountKey}`}
			entry={entry}
			onOpen={(accountKey) =>
				entry.account.agent === "pdev"
					? navigate({ to: "/settings/usage", search: {} })
					: navigate({
							to: "/settings/agents",
							search: accountKey ? { accountKey } : {},
						})
			}
		/>
	));
}
