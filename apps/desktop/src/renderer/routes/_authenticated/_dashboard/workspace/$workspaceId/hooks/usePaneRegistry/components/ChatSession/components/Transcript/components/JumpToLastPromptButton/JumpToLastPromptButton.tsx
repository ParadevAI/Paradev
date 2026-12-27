import { useLingui } from "@lingui/react/macro";
import { useMessageScrollerVisibility } from "@superset/chat-ui/MessageScroller";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { ArrowUpIcon } from "lucide-react";
import type { TranscriptRow } from "../../utils/transcriptRows";
import { lastPromptAbove } from "./utils/lastPromptAbove";

export function JumpToLastPromptButton({
	rows,
	onJump,
}: {
	rows: readonly TranscriptRow[];
	onJump: (messageId: string) => void;
}) {
	const { t } = useLingui();
	const { visibleMessageIds } = useMessageScrollerVisibility();
	const promptId = lastPromptAbove(rows, visibleMessageIds);
	if (promptId === null) return null;
	const label = t({ message: "Jump to your last message" });
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<button
					aria-label={label}
					className="pointer-events-auto flex size-9 cursor-pointer items-center justify-center rounded-full bg-background/80 text-muted-foreground shadow-sm ring-1 ring-border backdrop-blur transition-colors duration-150 hover:text-foreground"
					onClick={() => onJump(promptId)}
					type="button"
				>
					<ArrowUpIcon className="size-4.5" />
				</button>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}
