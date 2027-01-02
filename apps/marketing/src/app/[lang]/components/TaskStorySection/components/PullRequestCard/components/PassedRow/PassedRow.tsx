import type { ReactNode } from "react";
import { LuCircleCheck } from "react-icons/lu";

interface PassedRowProps {
	children: ReactNode;
}

export function PassedRow({ children }: PassedRowProps) {
	return (
		<p className="flex items-center gap-2.5">
			<LuCircleCheck className="size-4 shrink-0 text-success" />
			{children}
		</p>
	);
}
