import type { ReactNode } from "react";
import type { IconType } from "react-icons";

interface ToolButtonProps {
	icon: IconType;
	label: ReactNode;
	detail?: ReactNode;
	onClick: () => void;
}

/** One choice of the New Tab. */
export function ToolButton({
	icon: Icon,
	label,
	detail,
	onClick,
}: ToolButtonProps) {
	return (
		<button
			type="button"
			onClick={onClick}
			className="flex min-h-9 min-w-0 items-center gap-2.5 rounded-md bg-muted/40 px-3 py-1.5 text-left text-sm transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<Icon
				aria-hidden="true"
				className="size-4 shrink-0 text-muted-foreground"
			/>
			<span className="truncate">{label}</span>
			<span className="ml-auto shrink-0 text-muted-foreground text-xs empty:hidden">
				{detail}
			</span>
		</button>
	);
}
