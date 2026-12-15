import { Trans } from "@lingui/react/macro";
import { Label } from "@superset/ui/label";
import { Switch } from "@superset/ui/switch";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useSettings } from "renderer/stores/settings";
import { useUsageEmails } from "../../hooks/useUsageEmails";
import { UsageRingsMenu } from "./components/UsageRingsMenu";

export function UsageRingsToggle() {
	const isShown = useSettings((s) => s.showRailUsage);
	const updateSetting = useSettings((s) => s.update);
	const preferences = useSettings((s) => s.railUsage);
	const { activeHostUrl } = useLocalHostService();
	const { accounts } = useAgentAccounts(isShown ? activeHostUrl : null);
	const showPdev = useIsAgentPresetEnabled()("pdev");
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
				hideEmails={hideEmails}
				disabled={!isShown}
				preferences={preferences}
				onChange={(next) => updateSetting("railUsage", next)}
			/>
		</div>
	);
}
