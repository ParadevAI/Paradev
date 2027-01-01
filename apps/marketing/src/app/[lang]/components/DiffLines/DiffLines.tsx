const CHANGE_STYLES = {
	add: { row: "bg-success/10", sign: "+", signColor: "text-success" },
	remove: {
		row: "bg-destructive/15",
		sign: "−",
		signColor: "text-destructive",
	},
} as const;

export interface DiffLine {
	number: number;
	code: string;
	change?: keyof typeof CHANGE_STYLES;
	selected?: boolean;
}

interface DiffLinesProps {
	lines: readonly DiffLine[];
}

export function DiffLines({ lines }: DiffLinesProps) {
	return (
		<div className="overflow-hidden font-mono text-xs leading-6">
			{lines.map(({ number, code, change, selected }) => {
				const style = change && CHANGE_STYLES[change];
				return (
					<div
						key={`${number}-${change}`}
						className={`flex gap-3 px-4 ${selected ? "bg-foreground/15" : (style?.row ?? "")}`}
					>
						<span className="w-5 shrink-0 text-right text-muted-foreground/80 tabular-nums">
							{number}
						</span>
						<span className={`w-2 shrink-0 ${style?.signColor ?? ""}`}>
							{style?.sign}
						</span>
						<span className="whitespace-pre text-foreground/90">{code}</span>
					</div>
				);
			})}
		</div>
	);
}
