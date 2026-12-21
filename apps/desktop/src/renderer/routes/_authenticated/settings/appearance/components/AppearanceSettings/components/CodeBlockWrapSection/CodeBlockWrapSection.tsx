import { useLingui } from "@lingui/react/macro";
import { Label } from "@superset/ui/label";
import { Switch } from "@superset/ui/switch";
import { HighlightText } from "renderer/routes/_authenticated/settings/components/HighlightText";
import {
	useSetWrapCodeBlocks,
	useWrapCodeBlocks,
} from "renderer/stores/markdown-preferences";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";

export function CodeBlockWrapSection() {
	const { t } = useLingui();
	const wrapCodeBlocks = useWrapCodeBlocks();
	const setWrapCodeBlocks = useSetWrapCodeBlocks();
	const searchQuery = useSettingsSearchQuery();

	return (
		<div className="flex items-center justify-between gap-6 p-4">
			<div className="min-w-0 flex-1 space-y-0.5">
				<Label htmlFor="wrap-code-blocks" className="text-sm font-medium">
					<HighlightText
						text={t({ message: "Wrap code blocks" })}
						query={searchQuery}
					/>
				</Label>
				<p className="text-xs text-muted-foreground">
					<HighlightText
						text={t({
							message:
								"Wrap long lines in chat code blocks instead of scrolling sideways. The Wrap lines button on a code block also changes this setting.",
						})}
						query={searchQuery}
					/>
				</p>
			</div>
			<Switch
				id="wrap-code-blocks"
				checked={wrapCodeBlocks}
				onCheckedChange={setWrapCodeBlocks}
			/>
		</div>
	);
}
