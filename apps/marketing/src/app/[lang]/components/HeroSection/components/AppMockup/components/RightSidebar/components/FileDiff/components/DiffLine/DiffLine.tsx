import type { DiffRow } from "../../../../../../types";
import { CodeText } from "./components/CodeText";

const LINE_TONE = {
	add: {
		row: "bg-emerald-600/[0.08]",
		bar: "bg-emerald-600",
		mark: "bg-emerald-600/[0.22]",
		sign: "+",
	},
	del: {
		row: "bg-rose-600/[0.08]",
		bar: "bg-rose-600",
		mark: "bg-rose-600/[0.22]",
		sign: "−",
	},
} as const;

interface DiffLineProps {
	row: Extract<DiffRow, { kind: "line" }>;
}

export function DiffLine({ row }: DiffLineProps) {
	const tone = row.change ? LINE_TONE[row.change] : null;
	const [before, after] = row.mark ? row.code.split(row.mark) : [row.code, ""];

	return (
		<div
			className={`relative flex h-5 items-center gap-1.5 pr-2 pl-3 font-mono text-[12px] leading-5 ${tone?.row ?? ""}`}
		>
			{tone && (
				<span className={`absolute inset-y-0 left-0 w-0.5 ${tone.bar}`} />
			)}
			<span className="w-5 shrink-0 text-right text-foreground/60 tabular-nums">
				{row.number}
			</span>
			<span
				className={`w-2 shrink-0 ${row.change === "del" ? "text-red-700" : "text-emerald-700"}`}
			>
				{tone?.sign}
			</span>
			<span className="whitespace-pre text-foreground/80">
				<CodeText code={before ?? ""} />
				{row.mark && (
					<span className={`rounded-[3px] ${tone?.mark ?? ""}`}>
						{row.mark}
					</span>
				)}
				<CodeText code={after ?? ""} />
			</span>
		</div>
	);
}
