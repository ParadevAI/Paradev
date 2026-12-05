/**
 * Marks an element outside a sidebar, such as a centered chat column, that
 * glides to its new place while the sidebar moves instead of jumping there.
 */
export const SLIDE_FOLLOWER_CLASSNAME = "slide-follower";

export interface Follower {
	element: HTMLElement;
	/** The translate that keeps the element where it was when the move started. */
	from: number;
	/** The translate that puts the element where it settles. */
	to: number;
}

/** Where each follower outside `slide` is on screen now. */
export function locateFollowers(
	slide: HTMLElement | null,
): Map<HTMLElement, number> {
	const lefts = new Map<HTMLElement, number>();
	if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
		return lefts;
	for (const element of document.querySelectorAll<HTMLElement>(
		`.${SLIDE_FOLLOWER_CLASSNAME}`,
	)) {
		if (!slide?.contains(element))
			lefts.set(element, element.getBoundingClientRect().left);
	}
	return lefts;
}

/**
 * Call once the sidebar is laid out for the move. The open layout is measured
 * by giving `slide` its open width for a moment.
 */
export function planFollowers(
	slide: HTMLElement,
	startLefts: Map<HTMLElement, number>,
	openWidth: number,
	to: "open" | "closed",
): Follower[] {
	const elements = [...startLefts.keys()].filter(
		(element) => element.isConnected,
	);
	if (elements.length === 0) return [];
	const shifts = elements.map(currentShift);
	const leftsOf = () =>
		elements.map(
			(element, index) => element.getBoundingClientRect().left - shifts[index],
		);
	const moving = leftsOf();
	const width = slide.style.width;
	slide.style.width = `${openWidth}px`;
	const open = leftsOf();
	slide.style.width = width;
	return elements
		.map((element, index) => ({
			element,
			from: (startLefts.get(element) ?? moving[index]) - moving[index],
			to: (to === "open" ? open[index] : moving[index]) - moving[index],
		}))
		.filter(({ from, to }) => Math.abs(from) >= 0.5 || Math.abs(to) >= 0.5);
}

export function holdFollowers(followers: Follower[]): void {
	for (const { element, from } of followers) {
		element.style.transition = "none";
		element.style.translate = `${from}px`;
		element.style.willChange = "translate";
	}
}

export function moveFollowers(followers: Follower[], durationMs: number): void {
	for (const { element, to } of followers) {
		element.style.transition = `translate ${durationMs}ms ease`;
		element.style.translate = `${to}px`;
	}
}

export function releaseFollowers(followers: Follower[]): void {
	for (const { element } of followers) {
		element.style.transition = "";
		element.style.translate = "";
		element.style.willChange = "";
	}
}

function currentShift(element: HTMLElement): number {
	return Number.parseFloat(getComputedStyle(element).translate) || 0;
}
