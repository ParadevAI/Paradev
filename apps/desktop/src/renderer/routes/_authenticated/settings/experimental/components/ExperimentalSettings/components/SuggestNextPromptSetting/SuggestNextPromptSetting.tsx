import { useLingui } from "@lingui/react/macro";
import { Label } from "@superset/ui/label";
import { Switch } from "@superset/ui/switch";
import { HighlightText } from "renderer/routes/_authenticated/settings/components/HighlightText";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";
import {
	useSuggestNextPromptEnabled,
	useSuggestNextPromptStore,
} from "renderer/stores/suggest-next-prompt";

export function SuggestNextPromptSetting() {
	const { t } = useLingui();
	const searchQuery = useSettingsSearchQuery();
	const enabled = useSuggestNextPromptEnabled();
	const setEnabled = useSuggestNextPromptStore((state) => state.setEnabled);
	return (
		<div className="flex items-center justify-between gap-6">
			<div className="min-w-0 flex-1 space-y-0.5">
				<Label htmlFor="suggest-next-prompt" className="text-sm font-medium">
					<HighlightText
						text={t({ message: "Suggest next prompt" })}
						query={searchQuery}
					/>
				</Label>
				<p className="text-xs text-muted-foreground">
					<HighlightText
						text={t({
							message:
								"Suggest a follow-up using the active chat model when supported. This can use additional model quota.",
						})}
						query={searchQuery}
					/>
				</p>
			</div>
			<Switch
				id="suggest-next-prompt"
				checked={enabled}
				onCheckedChange={setEnabled}
			/>
		</div>
	);
}
