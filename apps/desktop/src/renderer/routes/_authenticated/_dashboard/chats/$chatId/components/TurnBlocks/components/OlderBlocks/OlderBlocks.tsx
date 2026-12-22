import type { TurnStream } from "@superset/chats-sync";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { useEffect, useRef } from "react";
import { LuLoader } from "react-icons/lu";

interface OlderBlocksProps {
	state: NonNullable<TurnStream["older"]>;
	onLoad: () => void;
}

/** Above a turn's first loaded block: asks for the ones before it when it scrolls into view. */
export function OlderBlocks({ state, onLoad }: OlderBlocksProps) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!ref.current) return;
		const observer = new IntersectionObserver(([entry]) => {
			if (entry?.isIntersecting) onLoad();
		});
		observer.observe(ref.current);
		return () => observer.disconnect();
	}, [onLoad]);
	return (
		<div
			ref={ref}
			className="flex h-6 items-center justify-center text-muted-foreground [overflow-anchor:none]"
		>
			{state === "loading" && (
				<SpinningIcon
					icon={LuLoader}
					className="size-4 animate-[spin_1s_steps(60)_infinite]"
				/>
			)}
		</div>
	);
}
