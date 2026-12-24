import { useLingui } from "@lingui/react/macro";
import {
	HEADER_ICON_BUTTON_CLASS,
	HEADER_ICON_STROKE_WIDTH,
} from "@superset/ui/lib/header-controls";
import { cn } from "@superset/ui/utils";
import { LuPanelRight } from "react-icons/lu";
import { HotkeyTooltip, useHotkey } from "renderer/hotkeys";

interface ChatDetailsButtonProps {
	isPanelOpen: boolean;
	onTogglePanel: () => void;
}

/** Opens the side panel; an open panel has its own close button, and the key works for both. */
export function ChatDetailsButton({
	isPanelOpen,
	onTogglePanel,
}: ChatDetailsButtonProps) {
	const { t } = useLingui();
	useHotkey("TOGGLE_SIDEBAR", onTogglePanel);
	if (isPanelOpen) return null;
	return (
		<HotkeyTooltip id="TOGGLE_SIDEBAR">
			<button
				type="button"
				aria-label={t({ message: "Chat details" })}
				onClick={onTogglePanel}
				className={cn(HEADER_ICON_BUTTON_CLASS, "no-drag")}
			>
				<LuPanelRight
					className="size-4"
					strokeWidth={HEADER_ICON_STROKE_WIDTH}
				/>
			</button>
		</HotkeyTooltip>
	);
}
