import type { ReactNode } from "react";

interface MockButtonProps {
	children: ReactNode;
	primary?: boolean;
	className?: string;
}

export function MockButton({
	children,
	primary,
	className = "",
}: MockButtonProps) {
	return (
		<span
			className={`flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 font-medium text-[13px] ${primary ? "bg-foreground text-background" : "border border-border text-foreground"} ${className}`}
		>
			{children}
		</span>
	);
}
