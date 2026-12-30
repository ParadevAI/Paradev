import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useHostPdevUsage } from "renderer/hooks/host-service/useHostAgentRouter";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { useSettings } from "renderer/stores/settings";
import { pdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { QUOTA_AGENT_ORDER } from "renderer/utils/usage/quotaAgentLabels";
import { RailUsageRing } from "./components/RailUsageRing";
import { type RailUsageEntry, selectRailUsage } from "./utils/selectRailUsage";

export function RailUsage() {
	const navigate = useNavigate();
	const [openRingKey, setOpenRingKey] = useState<string | null>(null);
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

	const ringKeyOf = (entry: RailUsageEntry) =>
		`${entry.account.agent}:${entry.account.accountKey}`;
	const isAnyCardOpen = entries.some(
		(entry) => ringKeyOf(entry) === openRingKey,
	);

	return entries.map((entry) => {
		const ringKey = ringKeyOf(entry);
		return (
			<RailUsageRing
				key={ringKey}
				entry={entry}
				opensInstantly={isAnyCardOpen}
				onCardOpenChange={(isOpen) =>
					setOpenRingKey((current) => {
						if (isOpen) return ringKey;
						return current === ringKey ? null : current;
					})
				}
				onOpen={(accountKey) =>
					entry.account.agent === "pdev"
						? navigate({ to: "/settings/usage", search: {} })
						: navigate({
								to: "/settings/agents",
								search: accountKey ? { accountKey } : {},
							})
				}
			/>
		);
	});
}
