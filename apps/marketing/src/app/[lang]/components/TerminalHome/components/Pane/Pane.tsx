import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

interface PaneProps {
	title: ReactNode;
	meta?: ReactNode;
	active?: boolean;
	className?: string;
	children: ReactNode;
}

export function Pane({ title, meta, active, className, children }: PaneProps) {
	return (
		<div
			className={cn(
				"relative min-w-0 border-(color:--tty-line) border-t",
				active &&
					"after:pointer-events-none after:absolute after:inset-x-0 after:-top-px after:bottom-0 after:border after:border-brand max-lg:after:border-x-0 lg:after:-right-px",
				className,
			)}
		>
			<div className="absolute inset-x-2 -top-3 z-10 flex h-6 items-center justify-between gap-4 whitespace-nowrap text-xs sm:inset-x-4">
				<span
					className={cn(
						"flex min-w-0 items-center gap-2 bg-background px-2",
						active ? "text-brand-light" : "text-foreground",
					)}
				>
					{title}
				</span>
				{meta && (
					<span className="bg-background px-2 text-(color:--tty-dim)">
						{meta}
					</span>
				)}
			</div>
			{children}
		</div>
	);
}
