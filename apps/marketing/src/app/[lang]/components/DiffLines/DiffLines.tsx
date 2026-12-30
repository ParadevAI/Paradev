import { playStep } from "../PlayOnView";

export interface DiffLine {
	text: string;
	change?: "add" | "remove";
	number?: number;
}

const CHANGE = {
	add: { sign: "+", className: "bg-[#d9d9d9]" },
	remove: { sign: "−", className: "bg-fog text-muted-foreground" },
};

export function DiffLines({
	lines,
	step = 0,
}: {
	lines: DiffLine[];
	step?: number;
}) {
	return (
		<div className="overflow-hidden font-mono text-[0.8125rem] leading-7 tracking-[-0.01em] whitespace-pre text-ink">
			{lines.map((line, index) => (
				<div
					key={`${line.number}${line.text}`}
					style={playStep(step + index * 0.6)}
					className={`play-step px-[1.125rem] ${line.change ? CHANGE[line.change].className : ""}`}
				>
					{line.number && (
						<span className="mr-3 inline-block w-5 text-muted-foreground">
							{line.number}
						</span>
					)}
					{line.change ? CHANGE[line.change].sign : " "} {line.text}
				</div>
			))}
		</div>
	);
}
