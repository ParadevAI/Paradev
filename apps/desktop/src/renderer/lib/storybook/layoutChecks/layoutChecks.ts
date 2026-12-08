import { expect, userEvent } from "storybook/test";

const TOLERANCE_PX = 1;

function clips(element: Element): boolean {
	const { overflowX, overflowY } = getComputedStyle(element);
	return overflowX !== "visible" || overflowY !== "visible";
}

function outside(box: DOMRect, rect: DOMRect): boolean {
	return (
		rect.left < box.left - TOLERANCE_PX ||
		rect.right > box.right + TOLERANCE_PX ||
		rect.top < box.top - TOLERANCE_PX ||
		rect.bottom > box.bottom + TOLERANCE_PX
	);
}

function visibleChildren(element: Element): Element[] {
	return Array.from(element.children).filter((child) => {
		const rect = child.getBoundingClientRect();
		return rect.width > 0 || rect.height > 0;
	});
}

/** Every element of `card` stays inside its rect. A clipping descendant counts as one box. */
export function expectInsideBox(card: Element) {
	const box = card.getBoundingClientRect();
	const escaped: string[] = [];
	const walk = (element: Element) => {
		for (const child of visibleChildren(element)) {
			const textOverflows =
				!clips(child) &&
				child.clientWidth > 0 &&
				child.scrollWidth > child.clientWidth + TOLERANCE_PX;
			if (outside(box, child.getBoundingClientRect()) || textOverflows) {
				escaped.push(
					`${child.tagName.toLowerCase()} "${child.textContent?.slice(0, 40)}"`,
				);
			}
			if (!clips(child)) walk(child);
		}
	};
	walk(card);
	expect(escaped, "elements outside their card").toEqual([]);
}

/** Text of more than a few words never wraps one word per line. */
export function expectNoSqueezedText(root: Element, minWidthPx = 64) {
	const squeezed: string[] = [];
	for (const element of root.querySelectorAll("*")) {
		const ownText = Array.from(element.childNodes)
			.filter((node) => node.nodeType === Node.TEXT_NODE)
			.map((node) => node.textContent ?? "")
			.join("")
			.trim();
		if (ownText.split(/\s+/).length < 3) continue;
		const { width } = element.getBoundingClientRect();
		if (width > 0 && width < minWidthPx) squeezed.push(ownText.slice(0, 40));
	}
	expect(squeezed, "text squeezed narrower than its minimum").toEqual([]);
}

export function expectNoPageScroll() {
	const page = document.scrollingElement ?? document.documentElement;
	expect(page.scrollWidth, "horizontal page scroll").toBeLessThanOrEqual(
		page.clientWidth,
	);
}

/** All three layout checks on one card, and the card inside its pane when one is given. */
export function expectSoundLayout(card: Element, pane?: Element | null) {
	expectInsideBox(card);
	if (pane && pane !== card) expectInsideBox(pane);
	expectNoSqueezedText(card);
	expectNoPageScroll();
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
