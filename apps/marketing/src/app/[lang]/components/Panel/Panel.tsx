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
			className={`panel rounded-[10px] bg-card text-sm text-foreground transition-[translate,box-shadow] duration-500 ease-out shadow-[0_0_0_1px_#1f1f1c0d,0_1px_2px_#1f1f1c0d,0_8px_24px_-8px_#1f1f1c1a] ${className}`}
		>
			{children}
		</div>
	);
}
