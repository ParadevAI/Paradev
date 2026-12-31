/** The laid-out line that holds the character at `offset`. */
export function lineAt<Line extends { text: string }>(
	lines: readonly Line[],
	offset: number,
): Line | undefined {
	let end = 0;
	for (const line of lines) {
		end += line.text.length;
		if (offset < end) return line;
	}
	return undefined;
}
