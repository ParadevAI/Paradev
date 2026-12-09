import { expect, userEvent } from "storybook/test";

const TOLERANCE_PX = 1;

function clips(element: Element): boolean {
	const { overflowX, overflowY, maskImage, clipPath } =
		getComputedStyle(element);
	return (
		overflowX !== "visible" ||
		overflowY !== "visible" ||
		maskImage !== "none" ||
		clipPath !== "none"
	);
}

interface InsideBoxOptions {
	/** False for a story that is wider than the canvas on purpose. */
	horizontal?: boolean;
}

function outside(box: DOMRect, rect: DOMRect, horizontal = true): boolean {
	return (
		(horizontal &&
			(rect.left < box.left - TOLERANCE_PX ||
				rect.right > box.right + TOLERANCE_PX)) ||
		rect.top < box.top - TOLERANCE_PX ||
		rect.bottom > box.bottom + TOLERANCE_PX
	);
}

function fullyOutside(box: DOMRect, rect: DOMRect): boolean {
	return (
		rect.right <= box.left ||
		rect.left >= box.right ||
		rect.bottom <= box.top ||
		rect.top >= box.bottom
	);
}

function outOfFlow(element: Element): boolean {
	const { position } = getComputedStyle(element);
	return position === "absolute" || position === "fixed";
}

/** Screen reader text, such as `sr-only`: it is in the page but takes one pixel or less. */
function visuallyHidden(element: Element): boolean {
	const { width, height } = element.getBoundingClientRect();
	return width <= 1 && height <= 1;
}

/** An animation, running or paused, moves it: its box now is not where it rests. */
function moving(element: Element): boolean {
	return element
		.getAnimations()
		.some(
			(animation) =>
				animation.playState !== "finished" &&
				animation.effect instanceof KeyframeEffect &&
				animation.effect
					.getKeyframes()
					.some((frame) => "transform" in frame || "translate" in frame),
		);
}

function visibleChildren(element: Element): Element[] {
	return Array.from(element.children).filter((child) => {
		const rect = child.getBoundingClientRect();
		return (
			(rect.width > 0 || rect.height > 0) &&
			!visuallyHidden(child) &&
			getComputedStyle(child).opacity !== "0" &&
			!moving(child)
		);
	});
}

function ownTextRects(element: Element): DOMRect[] {
	const rects: DOMRect[] = [];
	for (const node of element.childNodes) {
		if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
		const range = document.createRange();
		range.selectNodeContents(node);
		for (const rect of range.getClientRects()) {
			if (rect.width > 0) rects.push(rect);
		}
	}
	return rects;
}

/** The right edge without a negative right margin, which bleeds past the parent on purpose. */
function marginBoxRight(element: Element, scale: number): number {
	const marginRight = Number.parseFloat(getComputedStyle(element).marginRight);
	return (
		element.getBoundingClientRect().right + Math.min(0, marginRight) * scale
	);
}

/** Text or an in-flow child past the right edge. Absolute children (badges, menus) are placed on purpose. */
function contentOverflows(element: Element): boolean {
	if (element.clientWidth === 0) return false;
	if (element.scrollWidth <= element.clientWidth + TOLERANCE_PX) return false;
	const rect = element.getBoundingClientRect();
	const scale =
		element instanceof HTMLElement && element.offsetWidth > 0
			? rect.width / element.offsetWidth
			: 1;
	const contentRight =
		rect.left + (element.clientLeft + element.clientWidth) * scale;
	const rights = [
		...visibleChildren(element)
			.filter((child) => !outOfFlow(child))
			.map((child) => marginBoxRight(child, scale)),
		...ownTextRects(element).map((text) => text.right),
	];
	return rights.some((right) => right > contentRight + TOLERANCE_PX);
}

function describe(element: Element): string {
	return `${element.tagName.toLowerCase()} "${element.textContent?.slice(0, 40)}"`;
}

/**
 * Elements of `card` outside its rect, or whose content goes past their own edge. A clipping
 * descendant counts as one box. A fixed element is measured against the viewport, and one
 * wholly outside it (an off-canvas sidebar) is not on screen.
 */
export function findOutsideBox(
	card: Element,
	{ horizontal = true }: InsideBoxOptions = {},
): string[] {
	const viewport = new DOMRect(0, 0, innerWidth, innerHeight);
	const escaped: string[] = [];
	const walk = (element: Element, box: DOMRect) => {
		for (const child of visibleChildren(element)) {
			const rect = child.getBoundingClientRect();
			const fixed = getComputedStyle(child).position === "fixed";
			if (fixed && fullyOutside(viewport, rect)) continue;
			const childBox = fixed ? viewport : box;
			const overflows = horizontal && !clips(child) && contentOverflows(child);
			if (outside(childBox, rect, horizontal) || overflows) {
				escaped.push(describe(child));
			}
			if (!clips(child)) walk(child, childBox);
		}
	};
	walk(card, card.getBoundingClientRect());
	return escaped;
}

/** Every element of `card` stays inside its rect. A clipping descendant counts as one box. */
export function expectInsideBox(card: Element) {
	expect(findOutsideBox(card), "elements outside their card").toEqual([]);
}

function lineCount(rects: DOMRect[]): number {
	const tops = rects.map((rect) => rect.top).sort((a, b) => a - b);
	let lines = 0;
	let lastTop = Number.NEGATIVE_INFINITY;
	for (const top of tops) {
		if (top - lastTop > TOLERANCE_PX) lines++;
		lastTop = top;
	}
	return lines;
}

/** Neither the element nor a parent up to `root` is at opacity 0 or moved by an animation. */
function steadyOnScreen(element: Element, root: Element): boolean {
	for (let node: Element | null = element; node; node = node.parentElement) {
		if (getComputedStyle(node).opacity === "0" || moving(node)) return false;
		if (node === root) break;
	}
	return true;
}

/**
 * Text of more than a few words, narrower than `minWidthPx`, that wraps onto a second line
 * or is cut off. A short label that fits on one line is not squeezed.
 */
export function findSqueezedText(root: Element, minWidthPx = 64): string[] {
	const squeezed: string[] = [];
	for (const element of root.querySelectorAll("*")) {
		const ownText = Array.from(element.childNodes)
			.filter((node) => node.nodeType === Node.TEXT_NODE)
			.map((node) => node.textContent ?? "")
			.join("")
			.trim();
		if (ownText.split(/\s+/).length < 3) continue;
		const { width } = element.getBoundingClientRect();
		if (width === 0 || width >= minWidthPx || visuallyHidden(element)) continue;
		if (!steadyOnScreen(element, root)) continue;
		const cutOff =
			element.clientWidth > 0 &&
			element.scrollWidth > element.clientWidth + TOLERANCE_PX;
		if (cutOff || lineCount(ownTextRects(element)) > 1) {
			squeezed.push(ownText.slice(0, 40));
		}
	}
	return squeezed;
}

/** Text of more than a few words never wraps one word per line. */
export function expectNoSqueezedText(root: Element, minWidthPx = 64) {
	expect(
		findSqueezedText(root, minWidthPx),
		"text squeezed narrower than its minimum",
	).toEqual([]);
}

/** How many pixels the page scrolls sideways. */
export function findPageScroll(): number {
	const page = document.scrollingElement ?? document.documentElement;
	return Math.max(0, page.scrollWidth - page.clientWidth);
}

export function expectNoPageScroll() {
	expect(findPageScroll(), "horizontal page scroll").toBe(0);
}

/** All three layout checks on one card, and the card inside its pane when one is given. */
export function expectSoundLayout(card: Element, pane?: Element | null) {
	expectInsideBox(card);
	if (pane && pane !== card) expectInsideBox(pane);
	expectNoSqueezedText(card);
	expectNoPageScroll();
}

export type LayoutCheck = "inside-box" | "squeezed-text" | "page-scroll";

export interface LayoutProblem {
	check: LayoutCheck;
	element: string;
}

interface LayoutProblemOptions {
	/** The story is wider than the canvas on purpose: skip the side edges and the page scroll. */
	wide?: boolean;
}

/** The checks of `expectSoundLayout` on `root`, as a list instead of a failure. */
export function findLayoutProblems(
	root: Element,
	{ wide = false }: LayoutProblemOptions = {},
): LayoutProblem[] {
	const scroll = wide ? 0 : findPageScroll();
	return [
		...findOutsideBox(root, { horizontal: !wide }).map((element) => ({
			check: "inside-box" as const,
			element,
		})),
		...findSqueezedText(root).map((element) => ({
			check: "squeezed-text" as const,
			element,
		})),
		...(scroll > 0
			? [{ check: "page-scroll" as const, element: `page, ${scroll}px wide` }]
			: []),
	];
}

/** Tab from the page start until `target` has focus. */
export async function expectReachableByTab(target: Element, maxTabs = 20) {
	(document.activeElement as HTMLElement | null)?.blur();
	for (let tab = 0; tab < maxTabs; tab++) {
		await userEvent.tab();
		if (document.activeElement === target) return;
	}
	expect(document.activeElement, "focus after tabbing").toBe(target);
}
