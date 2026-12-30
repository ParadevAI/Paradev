export interface DiffBlock {
	kind: "add" | "del" | "context";
	/** The index of its first line. */
	start: number;
	text: string;
}

function kindOf(line: string): DiffBlock["kind"] {
	if (line.startsWith("+")) return "add";
	return line.startsWith("-") ? "del" : "context";
}

/** Joins neighbouring lines of one kind, so a long diff draws few views. */
export function diffBlocks(text: string): DiffBlock[] {
	if (text === "") return [];
	const blocks: DiffBlock[] = [];
	for (const [index, line] of text.split("\n").entries()) {
		const kind = kindOf(line);
		const last = blocks.at(-1);
		if (last?.kind === kind) last.text += `\n${line}`;
		else blocks.push({ kind, start: index, text: line });
	}
	return blocks;
}
