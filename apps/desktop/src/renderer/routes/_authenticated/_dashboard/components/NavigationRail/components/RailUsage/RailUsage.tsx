import { useNavigate } from "@tanstack/react-router";
import { useHostUsageQuota } from "renderer/hooks/host-service/useHostUsageQuota";
import { useAgentConfigs } from "renderer/hooks/useAgentConfigs";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { useSettings } from "renderer/stores/settings";
import { RailUsageRing } from "./components/RailUsageRing";
import { selectRailUsage } from "./utils/selectRailUsage";

export function RailUsage() {
	const navigate = useNavigate();
	const { activeHostUrl } = useLocalHostService();
	const isShown = useSettings((s) => s.showRailUsage);
	const hostUrl = isShown ? activeHostUrl : null;
	const quota = useHostUsageQuota(hostUrl);
	const configs = useAgentConfigs(hostUrl);
	if (!isShown) return null;
	const entries = selectRailUsage(quota.data ?? [], configs.data);

	return entries.map((entry) => (
		<RailUsageRing
			key={entry.account.accountKey}
			entry={entry}
			onOpen={() =>
				navigate({
					to: "/settings/usage",
					search: {
						agent: entry.account.agent,
						accountKey: entry.account.accountKey,
					},
				})
			}
		/>
	));
}
