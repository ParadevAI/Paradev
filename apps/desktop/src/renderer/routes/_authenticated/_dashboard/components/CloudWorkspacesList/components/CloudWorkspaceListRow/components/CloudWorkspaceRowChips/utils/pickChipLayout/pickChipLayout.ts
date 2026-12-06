export type ChipLayout = "full" | "compact" | "repo-and-more" | "more";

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

/** Each layout that can show these chips, widest first, with the width it needs. */
export function chipLayoutWidths(widths: ChipWidths): [ChipLayout, number][] {
	const bothShown = widths.repoFull > 0 && widths.pullRequest > 0;
	const layouts: [ChipLayout, number][] = [
		["full", span([widths.repoFull, widths.pullRequest])],
		["compact", span([widths.repoCompact, widths.pullRequest])],
	];
	if (bothShown) {
		layouts.push(
			["repo-and-more", span([widths.repoCompact, widths.moreForPullRequests])],
			["more", widths.moreForAll],
		);
	}
	return layouts;
}

/** The widest layout whose chips fit in `available` pixels; the narrowest one when none fits. */
export function pickChipLayout(
	available: number,
	widths: ChipWidths,
): ChipLayout {
	const layouts = chipLayoutWidths(widths);
	const fitting = layouts.find(([, width]) => width <= available);
	return (fitting ?? layouts[layouts.length - 1])[0];
}
