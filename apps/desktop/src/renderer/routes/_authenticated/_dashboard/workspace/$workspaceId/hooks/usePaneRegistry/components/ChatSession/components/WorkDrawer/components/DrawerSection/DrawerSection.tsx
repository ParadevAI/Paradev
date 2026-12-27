import { cn } from "@superset/ui/utils";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId } from "react";

export function DrawerSection({
	maxHeight,
	stopKey,
	tabbable,
	title,
	count,
	expanded,
	onToggle,
	banner,
	bannerScrolls = false,
	showHeader = true,
	children,
}: {
	maxHeight: string;
	stopKey: string;
	tabbable: boolean;
	title: string;
	count: number;
	expanded: boolean;
	onToggle: () => void;
	banner?: ReactNode;
	bannerScrolls?: boolean;
	showHeader?: boolean;
	children: ReactNode;
}) {
	const listId = useId();
	const open = expanded || !showHeader;
	return (
		<section className="flex min-h-0 flex-col p-1" style={{ maxHeight }}>
			{showHeader && (
				<button
					aria-controls={listId}
					aria-expanded={expanded}
					className="flex h-7 shrink-0 items-center gap-1.5 self-start rounded-md px-2 text-left font-sans text-muted-foreground text-xs outline-none transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
					data-drawer-stop={stopKey}
					onClick={onToggle}
					tabIndex={tabbable ? 0 : -1}
					type="button"
				>
					<ChevronDown
						className={cn(
							"size-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
							!expanded && "-rotate-90",
						)}
					/>
					<span className="font-medium">{title}</span>
					<span className="text-muted-foreground/70 tabular-nums">{count}</span>
				</button>
			)}
			{open && banner && !bannerScrolls && (
				<div className="shrink-0">{banner}</div>
			)}
			{open && (
				<div className="min-h-0 overflow-y-auto" data-work-drawer-scroller>
					{bannerScrolls && banner}
					<div aria-label={title} id={listId} role="listbox">
						{children}
					</div>
				</div>
			)}
		</section>
	);
}
