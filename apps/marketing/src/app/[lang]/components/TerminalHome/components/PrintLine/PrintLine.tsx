import { cn } from "@superset/ui/utils";
import type { CSSProperties, ReactNode } from "react";

interface PrintLineProps {
	line: number;
	className?: string;
	children?: ReactNode;
}

export function PrintLine({ line, className, children }: PrintLineProps) {
	return (
		<span
			className={cn("tty-print block min-h-[1lh]", className)}
			style={{ "--line": line } as CSSProperties}
		>
			{children}
		</span>
	);
}
