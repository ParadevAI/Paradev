import type { ReactNode } from "react";

interface ToolCardProps {
	icon: ReactNode;
	label: ReactNode;
	detail?: ReactNode;
	onOpen: () => void;
}

/** One of the side panel's pages, as a card on its home. */
export function ToolCard({ icon, label, detail, onOpen }: ToolCardProps) {
	return (
		<button
			type="button"
			onClick={onOpen}
			className="flex min-w-0 flex-col items-start gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:bg-fill-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<span className="flex size-6 items-center justify-center text-muted-foreground">
				{icon}
			</span>
			<span className="flex min-w-0 max-w-full flex-col">
				<span className="truncate font-medium text-sm">{label}</span>
				<span className="truncate text-muted-foreground text-xs empty:hidden">
					{detail}
				</span>
			</span>
		</button>
	);
}
