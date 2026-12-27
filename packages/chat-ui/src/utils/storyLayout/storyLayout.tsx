import type { Decorator } from "@storybook/react-vite";
import { expect } from "storybook/test";

export const NARROW_PANE = 320;
export const WIDE_PANE = 960;

export function paneOf(width: number): Decorator {
	return (Story) => (
		<div
			className="bg-background p-4 text-foreground text-sm"
			data-story-pane=""
			style={{ width }}
		>
			<Story />
		</div>
	);
}

/** The innermost pane: a story's own width sits inside the meta's. */
export function storyPane(canvasElement: HTMLElement): HTMLElement {
	const pane = [
		...canvasElement.querySelectorAll<HTMLElement>("[data-story-pane]"),
	].at(-1);
	if (!pane) throw new Error("story has no pane decorator");
	return pane;
}

/** Each element's box stays inside the outer box, with one pixel for rounding. */
export async function expectInside(
	outer: Element,
	elements: Iterable<Element>,
): Promise<void> {
	const box = outer.getBoundingClientRect();
	for (const element of elements) {
		const rect = element.getBoundingClientRect();
		if (rect.width === 0 && rect.height === 0) continue;
		await expect(rect.left).toBeGreaterThanOrEqual(box.left - 1);
		await expect(rect.right).toBeLessThanOrEqual(box.right + 1);
	}
}

export async function expectNoPageScroll(
	canvasElement: HTMLElement,
): Promise<void> {
	const root = canvasElement.ownerDocument.documentElement;
	await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
}

export async function expectMinWidth(
	element: Element,
	min: number,
): Promise<void> {
	await expect(element.getBoundingClientRect().width).toBeGreaterThanOrEqual(
		min,
	);
}
