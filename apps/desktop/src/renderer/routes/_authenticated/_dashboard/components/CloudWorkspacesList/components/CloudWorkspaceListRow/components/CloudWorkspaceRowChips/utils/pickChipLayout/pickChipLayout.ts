export type ChipLayout = "full" | "compact" | "repo-and-more" | "more" | "none";

export interface ChipWidths {
	repoFull: number;
	repoCompact: number;
	pullRequest: number;
	moreForPullRequests: number;
	moreForAll: number;
}

const GAP = 8;

function span(widths: number[]) {
	const shown = widths.filter((width) => width > 0);
	return (
		shown.reduce((sum, width) => sum + width, 0) +
		GAP * Math.max(0, shown.length - 1)
	);
}

/** Each layout that can show these chips, in order of preference, with the width it needs. */
export function chipLayoutWidths(widths: ChipWidths): [ChipLayout, number][] {
	const bothShown = widths.repoFull > 0 && widths.pullRequest > 0;
	const layouts: [ChipLayout, number][] = [
		["full", span([widths.repoFull, widths.pullRequest])],
		["compact", span([widths.repoCompact, widths.pullRequest])],
	];
	if (bothShown) {
		layouts.push([
			"repo-and-more",
			span([widths.repoCompact, widths.moreForPullRequests]),
		]);
	}
	if (widths.moreForAll > 0) layouts.push(["more", widths.moreForAll]);
	return layouts;
}

/** The widest layout whose chips fit in `available` pixels; no chips when none fits. */
export function pickChipLayout(
	available: number,
	widths: ChipWidths,
): ChipLayout {
	const fitting = chipLayoutWidths(widths).find(
		([, width]) => width <= available,
	);
	return fitting?.[0] ?? "none";
}
