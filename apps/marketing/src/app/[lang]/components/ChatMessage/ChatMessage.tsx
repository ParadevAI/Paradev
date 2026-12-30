import { BRAND } from "@superset/shared/brand";
import type { ReactNode } from "react";
import { IconTile } from "../IconTile";
import { ParadevMark } from "../ParadevMark";
import { playStep } from "../PlayOnView";

interface ChatMessageProps {
	author: string;
	meta?: string;
	step?: number;
	children: ReactNode;
}

export function ChatMessage({
	author,
	meta,
	step = 0,
	children,
}: ChatMessageProps) {
	const isParadev = author === BRAND.NAME;
	return (
		<div style={playStep(step)} className="play-step flex gap-3">
			<IconTile tone={isParadev ? "ink" : "fog"}>
				{isParadev ? <ParadevMark className="h-3.5 w-auto" /> : author[0]}
			</IconTile>
			<div className="min-w-0">
				<span className="font-semibold">{author}</span>{" "}
				{meta && <span className="text-xs text-muted-foreground">{meta}</span>}
				<p>{children}</p>
			</div>
		</div>
	);
}
