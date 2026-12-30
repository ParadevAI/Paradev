import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { playStep } from "../PlayOnView";

export function CheckItem({
	pending = false,
	step = 0,
	meta,
	children,
}: {
	pending?: boolean;
	step?: number;
	meta?: string;
	children: ReactNode;
}) {
	return (
		<div className="border-b border-ink px-3.5 last:border-b-0">
			<div
				style={playStep(step)}
				className={`play-step flex h-10 items-center gap-2.5 whitespace-nowrap ${pending ? "font-medium" : ""}`}
			>
				<span className="grid size-4 shrink-0 place-items-center">
					{pending ? (
						<i className="size-2.5 bg-ink motion-safe:animate-blink" />
					) : (
						<Check strokeWidth={2} className="play-pop size-4" />
					)}
				</span>
				<span className="truncate">{children}</span>
				{meta && (
					<span className="ml-auto pl-2 font-mono text-xs text-muted-foreground">
						{meta}
					</span>
				)}
			</div>
		</div>
	);
}
