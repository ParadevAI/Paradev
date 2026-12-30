import type { ReactNode } from "react";

export function Panel({
	className = "",
	children,
}: {
	className?: string;
	children?: ReactNode;
}) {
	return (
		<div
			className={`border border-ink bg-card text-sm text-foreground ${className}`}
		>
			{children}
		</div>
	);
}
