import { useLingui } from "@lingui/react/macro";
import { Switch } from "@superset/ui/switch";
import { useUserPreferences } from "renderer/hooks/useUserPreferences";
import { SettingsRow } from "renderer/routes/_authenticated/settings/components/SettingsRow";

export function WideTabsSetting() {
	const { t } = useLingui();
	const { preferences, setWideTabs } = useUserPreferences();

	return (
		<div className="px-4 py-1.5">
			<SettingsRow
				htmlFor="wide-tabs"
				label={t({ message: "Wider workspace tabs" })}
				hint={t({
					message:
						"Scroll horizontally to see more tabs and keep titles readable.",
				})}
			>
				<Switch
					id="wide-tabs"
					checked={preferences.wideTabs}
					onCheckedChange={setWideTabs}
				/>
			</SettingsRow>
		</div>
	);
}
