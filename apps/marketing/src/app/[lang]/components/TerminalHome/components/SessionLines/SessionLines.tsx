import { cn } from "@superset/ui/utils";
import type { SessionLine } from "../../sessions";
import { PrintLine } from "../PrintLine";

const TONES: Record<NonNullable<SessionLine["tone"]>, string> = {
	dim: "text-(color:--tty-dim)",
	added: "text-(color:--tty-green)",
	removed: "text-(color:--tty-red)",
	asking: "text-(color:--tty-yellow)",
};

interface SessionLinesProps {
	lines: SessionLine[];
	firstLine?: number;
}

export function SessionLines({ lines, firstLine = 0 }: SessionLinesProps) {
	return lines.map(({ id, mark, indent, tone, hideOnPhone, text }, index) => (
		<PrintLine
			key={id}
			line={firstLine + index}
			className={cn(
				"flex",
				indent && "pl-[2ch]",
				hideOnPhone && "max-sm:hidden",
				tone && TONES[tone],
			)}
		>
			<span className="w-[2ch] shrink-0">{mark}</span>
			<span className="truncate">{text}</span>
		</PrintLine>
	));
}
