import type { ReactNode } from "react";
import type { IconType } from "react-icons";

interface OriginLineProps {
	icon: IconType;
	children: ReactNode;
}

export function OriginLine({ icon: Icon, children }: OriginLineProps) {
	return (
		<div className="flex items-start justify-center gap-1.5 px-8 pt-3 pb-1 text-center text-muted-foreground text-xs">
			<Icon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
			<p className="min-w-0 break-words">{children}</p>
		</div>
	);
}
