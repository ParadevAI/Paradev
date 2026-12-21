import { fitToLineCell } from "../fitToLineCell";

interface Rect {
	top: number;
	height: number;
}

/**
 * Fits the selection rects of one document line, top to bottom, to line cells.
 * Each visual row starts where the row above ends, so wrapped rows abut and a
 * translucent fill never doubles up. Rects on the same row share one fit.
 */
export function stackSelectionRows(
	rects: readonly Rect[],
	lineHeight: number,
): Rect[] {
	const stacked: Rect[] = [];
	let rowTop: number | null = null;
	let rowFit: Rect = { top: 0, height: 0 };
	let bottomOfRowAbove = Number.NEGATIVE_INFINITY;
	for (const rect of rects) {
		if (rect.top !== rowTop) {
			const fit = fitToLineCell(rect, lineHeight);
			const top = Math.max(fit.top, bottomOfRowAbove);
			const bottom = Math.max(top, fit.top + fit.height);
			rowFit = { top, height: bottom - top };
			bottomOfRowAbove = bottom;
			rowTop = rect.top;
		}
		stacked.push(rowFit);
	}
	return stacked;
}
