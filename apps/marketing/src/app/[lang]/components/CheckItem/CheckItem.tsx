import { Check, Loader } from "lucide-react";
import type { ReactNode } from "react";
import { playStep } from "../PlayOnView";

export function CheckItem({
	pending = false,
	step = 0,
	children,
}: {
	pending?: boolean;
	step?: number;
	children: ReactNode;
}) {
	const Icon = pending ? Loader : Check;
	return (
		<div
			style={playStep(step)}
			className="play-step flex h-[2.375rem] items-center gap-2.5 whitespace-nowrap"
		>
			<Icon
				strokeWidth={1.5}
				className={`size-[0.9375rem] shrink-0 ${pending ? "text-ember-ink motion-safe:animate-tick" : "play-pop text-leaf"}`}
			/>
			{children}
		</div>
	);
}
