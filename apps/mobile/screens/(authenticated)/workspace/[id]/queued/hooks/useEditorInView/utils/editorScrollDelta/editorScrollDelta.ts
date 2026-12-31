interface VerticalRange {
	top: number;
	bottom: number;
}

/** How far to scroll so the editor fits in the visible range; its buttons win over its first line. */
export function editorScrollDelta(
	editor: VerticalRange,
	visible: VerticalRange,
): number {
	const hiddenBelow = editor.bottom - visible.bottom;
	const hiddenAbove = visible.top - editor.top;
	if (hiddenBelow > 0) return hiddenBelow;
	if (hiddenAbove > 0) return Math.max(-hiddenAbove, hiddenBelow);
	return 0;
}
