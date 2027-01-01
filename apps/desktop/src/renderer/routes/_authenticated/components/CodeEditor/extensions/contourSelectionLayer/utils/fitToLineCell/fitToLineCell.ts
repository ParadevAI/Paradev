/**
 * Grows a selection rect to at least one line cell, centered on the text.
 * A rect that spans several wrapped rows keeps its full height.
 */
export function fitToLineCell(
	rect: { top: number; height: number },
	lineHeight: number,
): { top: number; height: number } {
	const height = Math.max(lineHeight, rect.height);
	return { top: rect.top - (height - rect.height) / 2, height };
}
