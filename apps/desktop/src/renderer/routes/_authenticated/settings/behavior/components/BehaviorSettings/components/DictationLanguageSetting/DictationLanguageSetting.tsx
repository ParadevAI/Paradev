import { Trans, useLingui } from "@lingui/react/macro";
import { Label } from "@superset/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { HighlightText } from "renderer/routes/_authenticated/settings/components/HighlightText";
import { useSettings } from "renderer/stores/settings";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";
import { DICTATION_LANGUAGES, SYSTEM_LANGUAGE } from "./constants";

export function DictationLanguageSetting() {
	const { t } = useLingui();
	const searchQuery = useSettingsSearchQuery();
	const language = useSettings((s) => s.dictationLanguage);
	const updateSetting = useSettings((s) => s.update);
	const { data: platform } = electronTrpc.window.getPlatform.useQuery();
	if (platform !== "darwin") return null;

	return (
		<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4">
			<div className="min-w-0 flex-1 basis-64 space-y-0.5">
				<Label htmlFor="dictation-language" className="text-sm font-medium">
					<HighlightText
						text={t({ message: "On-device dictation language" })}
						query={searchQuery}
					/>
				</Label>
				<p className="text-xs text-muted-foreground">
					<Trans>
						The language your Mac transcribes. ChatGPT and Paradev's servers do
						not use this setting.
					</Trans>
				</p>
			</div>
			<Select
				value={language ?? SYSTEM_LANGUAGE}
				onValueChange={(value) =>
					updateSetting(
						"dictationLanguage",
						value === SYSTEM_LANGUAGE ? null : value,
					)
				}
			>
				<SelectTrigger id="dictation-language" className="w-[180px]">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={SYSTEM_LANGUAGE}>
						<Trans>System default</Trans>
					</SelectItem>
					{DICTATION_LANGUAGES.map(({ value, label }) => (
						<SelectItem key={value} value={value}>
							{label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}
