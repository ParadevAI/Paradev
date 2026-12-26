import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { expect, within } from "storybook/test";

const TOLERANCE_PX = 1;
const ICON_BUTTON_PX = 24;

function shownOpacity(element: Element, row: Element): number {
	let opacity = 1;
	for (
		let node: Element | null = element;
		node && node !== row.parentElement;
		node = node.parentElement
	) {
		opacity *= Number(getComputedStyle(node).opacity);
	}
	return opacity;
}

/** Steer, Remove and More actions show at rest, in that order, after the prompt text and inside the row. A folded Remove is hidden. */
export async function expectRowActionsShown(
	row: HTMLElement,
	steerLabel: "text" | "icon",
	remove: "shown" | "folded" = "shown",
) {
	const steerName = i18n._(msg({ message: "Steer" }));
	const removeButton = row.querySelector<HTMLElement>(
		`button[aria-label="${i18n._(msg({ message: "Remove queued message" }))}"]`,
	);
	if (!removeButton) throw new Error("Remove missing");
	await expect(removeButton.checkVisibility()).toBe(remove === "shown");
	const buttons = [
		within(row).getByRole("button", { name: steerName }),
		...(remove === "shown" ? [removeButton] : []),
		within(row).getByRole("button", {
			name: i18n._(msg({ message: "More actions" })),
		}),
	];
	const box = row.getBoundingClientRect();
	for (const button of buttons) {
		await expect(shownOpacity(button, row)).toBe(1);
		await expect(button.checkVisibility({ visibilityProperty: true })).toBe(
			true,
		);
		const rect = button.getBoundingClientRect();
		await expect(rect.left).toBeGreaterThanOrEqual(box.left - TOLERANCE_PX);
		await expect(rect.right).toBeLessThanOrEqual(box.right + TOLERANCE_PX);
	}
	const lefts = buttons.map((button) => button.getBoundingClientRect().left);
	await expect(lefts).toEqual([...lefts].sort((a, b) => a - b));

	const [steer] = buttons;
	if (!steer) throw new Error("Steer missing");
	const text = row.querySelector("[data-prompt-text]");
	if (text) {
		await expect(text.getBoundingClientRect().right).toBeLessThanOrEqual(
			steer.getBoundingClientRect().left + TOLERANCE_PX,
		);
	}
	const label = within(steer).getByText(steerName).getBoundingClientRect();
	if (steerLabel === "text") {
		await expect(label.width).toBeGreaterThan(TOLERANCE_PX);
	} else {
		await expect(steer.getBoundingClientRect().width).toBeLessThanOrEqual(
			ICON_BUTTON_PX + TOLERANCE_PX,
		);
	}
}
