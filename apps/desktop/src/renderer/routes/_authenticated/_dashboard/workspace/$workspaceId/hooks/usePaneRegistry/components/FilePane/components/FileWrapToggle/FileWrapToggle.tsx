import { useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { WrapText } from "lucide-react";
import {
	useFileEditorWrapLines,
	useSetFileEditorWrapLines,
} from "renderer/stores/file-editor-preferences";

export function FileWrapToggle() {
	const { t } = useLingui();
	const wrapLines = useFileEditorWrapLines();
	const setWrapLines = useSetFileEditorWrapLines();
	const label = t({ message: "Wrap lines" });

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<button
					type="button"
					aria-label={label}
					aria-pressed={wrapLines}
					onClick={() => setWrapLines(!wrapLines)}
					className={cn(
						"flex size-5 shrink-0 items-center justify-center rounded-md transition-colors",
						wrapLines
							? "bg-muted text-foreground"
							: "text-muted-foreground hover:text-foreground",
					)}
				>
					<WrapText className="size-3" />
				</button>
			</TooltipTrigger>
			<TooltipContent side="bottom">{label}</TooltipContent>
		</Tooltip>
	);
}
