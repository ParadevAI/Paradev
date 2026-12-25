import { Trans } from "@lingui/react/macro";
import { Label } from "@superset/ui/label";
import { Switch } from "@superset/ui/switch";
import { useHostPdevUsage } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { ringWindows } from "renderer/routes/_authenticated/utils/railUsageAccounts";
import { useSettings } from "renderer/stores/settings";
import { pdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { UsageRingsMenu } from "./components/UsageRingsMenu";

export function UsageRingsToggle({
	accounts,
	hostUrl,
	loading,
	hideEmails,
}: {
	accounts: readonly UsageAccount[];
	hostUrl: string | null;
	loading: boolean;
	hideEmails: boolean;
}) {
	const isShown = useSettings((s) => s.showRailUsage);
	const updateSetting = useSettings((s) => s.update);
	const preferences = useSettings((s) => s.railUsage);
	const pdevEnabled = useIsAgentPresetEnabled()("pdev");
	const pdev = useHostPdevUsage(isShown && pdevEnabled ? hostUrl : null);
	const showPdev =
		pdevEnabled &&
		!!pdev.data &&
		ringWindows(pdevUsageAccount(pdev.data)).length > 0;

	return (
		<div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
			<div className="flex min-w-0 items-center gap-3">
				<Switch
					id="usage-rail-rings"
					aria-describedby="usage-rail-rings-description"
					checked={isShown}
					onCheckedChange={(shown) => updateSetting("showRailUsage", shown)}
				/>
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
			</div>
			<UsageRingsMenu
				accounts={accounts}
				showPdev={showPdev}
				loading={loading || pdev.isLoading}
				hideEmails={hideEmails}
				disabled={!isShown}
				preferences={preferences}
				onChange={(next) => updateSetting("railUsage", next)}
			/>
		</div>
	);
}
