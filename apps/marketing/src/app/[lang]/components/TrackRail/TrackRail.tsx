import type { ReactNode } from "react";

interface TrackRailProps {
	children: ReactNode;
	bleed?: boolean;
	className?: string;
}

export function TrackRail({ children, bleed, className = "" }: TrackRailProps) {
	return (
		<span
			className={`agent-track-rail relative @container block overflow-hidden ${bleed ? "" : "agent-track-rail-snapped"} ${className}`}
		>
			{children}
		</span>
	);
}
