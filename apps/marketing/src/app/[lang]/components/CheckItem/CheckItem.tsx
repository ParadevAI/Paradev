import { Check, Loader } from "lucide-react";
import type { ReactNode } from "react";

export function CheckItem({
	pending = false,
	children,
}: {
	pending?: boolean;
	children: ReactNode;
}) {
	const Icon = pending ? Loader : Check;
	return (
		<div className="flex h-[2.375rem] items-center gap-2.5 whitespace-nowrap">
			<Icon
				strokeWidth={1.5}
				className={`size-[0.9375rem] shrink-0 ${pending ? "text-ember-ink" : "text-leaf"}`}
			/>
			{children}
		</div>
	);
}
