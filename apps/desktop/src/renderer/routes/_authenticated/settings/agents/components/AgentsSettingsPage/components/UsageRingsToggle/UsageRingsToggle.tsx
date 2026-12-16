import { Trans } from "@lingui/react/macro";
import { Label } from "@superset/ui/label";
import { Switch } from "@superset/ui/switch";
import { useHostPdevUsage } from "renderer/hooks/host-service/useHostAgentRouter";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { ringWindows } from "renderer/routes/_authenticated/utils/railUsageAccounts";
import { useSettings } from "renderer/stores/settings";
import { pdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { useUsageEmails } from "../../../../hooks/useUsageEmails";
import { UsageRingsMenu } from "./components/UsageRingsMenu";

export function UsageRingsToggle() {
	const isShown = useSettings((s) => s.showRailUsage);
	const updateSetting = useSettings((s) => s.update);
	const preferences = useSettings((s) => s.railUsage);
	const { activeHostUrl } = useLocalHostService();
	const { accounts, quotaQuery, routerQuery } = useAgentAccounts(
		isShown ? activeHostUrl : null,
	);
	const pdevEnabled = useIsAgentPresetEnabled()("pdev");
	const pdev = useHostPdevUsage(isShown && pdevEnabled ? activeHostUrl : null);
	const showPdev =
		pdevEnabled &&
		!!pdev.data &&
		ringWindows(pdevUsageAccount(pdev.data)).length > 0;
	const { hideEmails } = useUsageEmails();

	return (
		<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
			<div className="flex min-w-0 items-center gap-3">
				<Label
					id="usage-rail-rings-label"
					htmlFor="usage-rail-rings"
					className="text-xs leading-snug text-muted-foreground"
				>
					<Trans>Show quota rings on sidebar</Trans>
				</Label>
				<span id="usage-rail-rings-description" className="sr-only">
					<Trans>
						Show how much quota each model provider has used, at the bottom of
						the sidebar
					</Trans>
				</span>
				<Switch
					id="usage-rail-rings"
					aria-describedby="usage-rail-rings-description"
					checked={isShown}
					onCheckedChange={(shown) => updateSetting("showRailUsage", shown)}
				/>
			</div>
			<UsageRingsMenu
				accounts={accounts}
				showPdev={showPdev}
				loading={
					quotaQuery.isLoading || routerQuery.isLoading || pdev.isLoading
				}
				hideEmails={hideEmails}
				disabled={!isShown}
				preferences={preferences}
				onChange={(next) => updateSetting("railUsage", next)}
			/>
		</div>
	);
}
