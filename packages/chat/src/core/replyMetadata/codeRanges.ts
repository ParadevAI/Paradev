type Range = [number, number];

export function within(ranges: readonly Range[], index: number): boolean {
	return ranges.some(([open, close]) => index >= open && index < close);
}

function closingRun(text: string, from: number, run: string): number {
	const blankLine = text.indexOf("\n\n", from);
	const limit = blankLine === -1 ? text.length : blankLine;
	const runs = /`+/g;
	runs.lastIndex = from;
	for (let match = runs.exec(text); match; match = runs.exec(text)) {
		if (match.index >= limit) break;
		if (match[0].length === run.length) return match.index + run.length;
	}
	return blankLine === -1 ? -1 : -2;
}

export function codeRanges(text: string, messageEnded: boolean): Range[] {
	const ranges: Range[] = [];
	let fenceAt = -1;
	let fence = "";
	let listIndent = 0;
	const fencesByLine =
		/^( {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+)?( *)(`{3,}|~{3,})(.*)$/gm;
	for (const match of text.matchAll(fencesByLine)) {
		const [, list = "", indent = "", run = "", info = ""] = match;
		if (fenceAt === -1) {
			if (indent.length > 3 || (run.startsWith("`") && info.includes("`")))
				continue;
			fenceAt = match.index;
			fence = run;
			listIndent = list.length;
		} else if (
			!list &&
			indent.length <= listIndent + 3 &&
			run.charAt(0) === fence.charAt(0) &&
			run.length >= fence.length &&
			!info.trim()
		) {
			ranges.push([fenceAt, match.index + match[0].length]);
			fenceAt = -1;
		}
	}
	if (fenceAt !== -1) ranges.push([fenceAt, text.length]);
	const fences = [...ranges];
	const runs = /`+/g;
	for (let match = runs.exec(text); match; match = runs.exec(text)) {
		if (within(fences, match.index)) continue;
		const close = closingRun(text, match.index + match[0].length, match[0]);
		if (close >= 0) {
			ranges.push([match.index, close]);
			runs.lastIndex = close;
		} else if (close === -1 && !messageEnded) {
			ranges.push([match.index, text.length]);
			break;
		}
	}
	return ranges;
}
