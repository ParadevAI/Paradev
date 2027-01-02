import type { ReactNode } from "react";

const VARIANTS = {
	default: "bg-foreground text-background",
	outline: "border border-border text-foreground",
	ghost: "text-foreground",
};

interface MockButtonProps {
	children: ReactNode;
	variant?: keyof typeof VARIANTS;
}

export function MockButton({ children, variant = "default" }: MockButtonProps) {
	return (
		<span
			className={`flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 font-medium text-[13px] ${VARIANTS[variant]}`}
		>
			{children}
		</span>
	);
}
