import type { Decorator } from "@storybook/react-vite";
import { expect } from "storybook/test";

export const NARROW_PANE = 320;
export const WIDE_PANE = 960;

export const DEFAULT_PANE = 640;

/** Sets the pane width from `parameters.paneWidth`, so one story can be narrow. */
export const paneDecorator: Decorator = (Story, { parameters }) => (
	<div
		data-story-pane
		style={{ width: (parameters.paneWidth as number) ?? DEFAULT_PANE }}
	>
		<Story />
	</div>
);

/**
 * The box `element` must stay inside: the nearest box that hides overflow, or
 * `root`. Null when a scroller or an ellipsis is meant to take the overflow.
 */
function boundsOf(element: Element, root: Element): Element | null {
	for (
		let node = element.parentElement;
		node && node !== root;
		node = node.parentElement
	) {
		const style = getComputedStyle(node);
		if (style.overflowX === "visible") continue;
		if (style.overflowX === "auto" || style.overflowX === "scroll") return null;
		if (style.textOverflow === "ellipsis") return null;
		return node;
	}
	return root;
}

/** Nothing sticks out of its card or the pane, and nothing is cut off by a card. */
export async function expectInside(root: Element) {
	const outside = [...root.querySelectorAll("*")].filter((element) => {
		const rect = element.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return false;
		if (getComputedStyle(element).position === "fixed") return false;
		const bounds = boundsOf(element, root);
		if (!bounds) return false;
		const box = bounds.getBoundingClientRect();
		return rect.left < box.left - 1 || rect.right > box.right + 1;
	});
	await expect(
		outside.map((element) => element.outerHTML.slice(0, 120)),
	).toEqual([]);
}

/** Text squeezed to a word per line shows as a tall, very thin box. */
export async function expectNoSqueezedText(root: Element, minWidth = 40) {
	const squeezed = [...root.querySelectorAll("*")].filter((element) => {
		const ownText = [...element.childNodes]
			.filter((node) => node.nodeType === Node.TEXT_NODE)
			.map((node) => node.textContent ?? "")
			.join("")
			.trim();
		if (ownText.length < 12) return false;
		const rect = element.getBoundingClientRect();
		return rect.width > 0 && rect.width < minWidth;
	});
	await expect(
		squeezed.map((element) => element.textContent?.slice(0, 60)),
	).toEqual([]);
}

export async function expectNoPageScroll() {
	const page = document.scrollingElement ?? document.documentElement;
	await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
}

async function finishAnimations(root: Element) {
	await Promise.all(
		root
			.getAnimations({ subtree: true })
			.filter(
				(animation) =>
					animation.playState === "running" &&
					animation.effect?.getComputedTiming().endTime !==
						Number.POSITIVE_INFINITY,
			)
			.map((animation) => animation.finished),
	);
}

/** The layout checks every stress story runs on its pane. */
export async function expectLaidOut(canvasElement: HTMLElement) {
	const root =
		canvasElement.querySelector("[data-story-pane]") ?? canvasElement;
	await finishAnimations(root);
	await expectInside(root);
	await expectNoSqueezedText(root);
	await expectNoPageScroll();
}

/**
 * Text cut by a box ends in "…": the box has an ellipsis and holds the text
 * itself. Text inside an inline block or a flex item gets no ellipsis from it.
 */
export async function expectEllipsisWhereCut(root: Element) {
	const cut = [root, ...root.querySelectorAll("*")].filter((element) => {
		const style = getComputedStyle(element);
		if (style.overflowX !== "hidden" && style.overflowX !== "clip") {
			return false;
		}
		if (element.scrollWidth <= element.clientWidth + 1) return false;
		if (style.textOverflow !== "ellipsis") return true;
		const right = element.getBoundingClientRect().right;
		return [...element.querySelectorAll("*")].some(
			(child) =>
				!child.closest('[aria-hidden="true"]') &&
				getComputedStyle(child).display !== "inline" &&
				child.getBoundingClientRect().right > right + 1,
		);
	});
	await expect(cut.map((element) => element.outerHTML.slice(0, 120))).toEqual(
		[],
	);
}

/** The characters of `element`'s text show left to right in their own order. */
export async function expectReadsInOrder(element: Element) {
	const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	const lefts: number[] = [];
	for (let node = text.nextNode(); node; node = text.nextNode()) {
		const data = node.textContent ?? "";
		for (let index = 0; index < data.length; index++) {
			if (!data[index]?.trim()) continue;
			const range = document.createRange();
			range.setStart(node, index);
			range.setEnd(node, index + 1);
			lefts.push(range.getBoundingClientRect().left);
		}
	}
	const sorted = [...lefts].sort((a, b) => a - b);
	await expect(lefts).toEqual(sorted);
}
