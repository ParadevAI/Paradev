import { Trans, useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { Lock } from "lucide-react";

/** Takes the place of the mode picker in a side chat, whose mode is fixed. */
export function AskOnlyPill({ iconOnly }: { iconOnly?: boolean }) {
	const { t } = useLingui();
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<button
					aria-label={t({ message: "Ask-only" })}
					className="flex h-7 min-w-0 cursor-default items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[12px] text-foreground/80 outline-none focus-visible:ring-1 focus-visible:ring-ring"
					type="button"
					data-footer-label
				>
					<Lock className="size-3.5 shrink-0" />
					{!iconOnly && (
						<span className="truncate">
							<Trans>Ask-only</Trans>
						</span>
					)}
				</button>
			</TooltipTrigger>
			<TooltipContent>
				<Trans>
					A side chat stays ask-only. Use the main chat to make changes.
				</Trans>
			</TooltipContent>
		</Tooltip>
	);
}
