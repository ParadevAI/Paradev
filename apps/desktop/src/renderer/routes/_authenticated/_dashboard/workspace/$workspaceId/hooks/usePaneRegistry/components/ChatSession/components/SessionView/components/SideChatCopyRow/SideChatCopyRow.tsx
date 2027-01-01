import { Trans } from "@lingui/react/macro";
import { ChevronRight, MessagesSquare } from "lucide-react";

/** Stands for the messages a side chat copied from its main chat. */
export function SideChatCopyRow({
	title,
	expanded,
	onToggle,
}: {
	title: string | undefined;
	expanded: boolean;
	onToggle: () => void;
}) {
	return (
		<div className="flex items-center gap-2 text-muted-foreground text-xs">
			<MessagesSquare className="size-3.5 shrink-0" />
			<span className="min-w-0 truncate" title={title}>
				{title ? (
					<Trans>Copy of “{title}”</Trans>
				) : (
					<Trans>Copy of the main chat</Trans>
				)}
			</span>
			<button
				aria-expanded={expanded}
				className="group flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
				onClick={onToggle}
				type="button"
			>
				{expanded ? <Trans>Hide messages</Trans> : <Trans>Show messages</Trans>}
				<ChevronRight className="size-3 transition-transform group-aria-expanded:rotate-90" />
			</button>
			<span aria-hidden="true" className="h-px min-w-4 flex-1 bg-border" />
		</div>
	);
}
