import type { ReactNode } from "react";
import { IconTile, type TileTone } from "../IconTile";
import { ParadevMark } from "../ParadevMark";
import { playStep } from "../PlayOnView";

interface ChatMessageProps {
	author: string;
	meta?: string;
	tone?: TileTone;
	step?: number;
	children: ReactNode;
}

export function ChatMessage({
	author,
	meta,
	tone,
	step = 0,
	children,
}: ChatMessageProps) {
	return (
		<div style={playStep(step)} className="play-step flex gap-3">
			<IconTile tone={tone ?? "ink"}>
				{tone ? author[0] : <ParadevMark className="h-3.5 w-auto" />}
			</IconTile>
			<div className="min-w-0">
				{author}{" "}
				{meta && (
					<span className="text-[0.8125rem] text-muted-foreground">{meta}</span>
				)}
				<p className="text-foreground/80">{children}</p>
			</div>
		</div>
	);
}
