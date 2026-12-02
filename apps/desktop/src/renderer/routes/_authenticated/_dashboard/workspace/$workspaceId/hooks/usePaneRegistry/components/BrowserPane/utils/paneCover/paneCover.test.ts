import { describe, expect, test } from "bun:test";
import { isPaneCovered } from "./paneCover";

const box = { top: 100, left: 100, width: 400, height: 300 };

function element(rect: {
	left: number;
	top: number;
	width: number;
	height: number;
}) {
	const el = document.createElement("div");
	el.getBoundingClientRect = () => rect as DOMRect;
	return el;
}

function doc(layers: Element[], hit: (x: number, y: number) => Element | null) {
	return { body: { children: layers }, elementFromPoint: hit };
}

describe("isPaneCovered", () => {
	const placeholder = element(box);
	const app = element({ left: 0, top: 0, width: 1000, height: 800 });

	test("a pane with nothing over it is not covered", () => {
		expect(
			isPaneCovered(
				doc([app], () => placeholder),
				placeholder,
				box,
				[app],
			),
		).toBe(false);
	});

	test("an element of the app that takes the pointer inside the pane covers it", () => {
		const panel = element(box);
		expect(
			isPaneCovered(
				doc([app], () => panel),
				placeholder,
				box,
				[app],
			),
		).toBe(true);
	});

	test("a resize handle at the pane's edge does not cover it", () => {
		const handle = element({ left: 90, top: 100, width: 20, height: 300 });
		const hit = (x: number) => (x < 110 ? handle : placeholder);
		expect(isPaneCovered(doc([app], hit), placeholder, box, [app])).toBe(false);
	});

	test("a body-level layer covers the pane only where it overlaps", () => {
		const menu = element({ left: 450, top: 50, width: 200, height: 200 });
		const tooltip = element({ left: 600, top: 500, width: 80, height: 20 });
		const hit = () => placeholder;
		expect(isPaneCovered(doc([app, menu], hit), placeholder, box, [app])).toBe(
			true,
		);
		expect(
			isPaneCovered(doc([app, tooltip], hit), placeholder, box, [app]),
		).toBe(false);
	});

	test("a body-level layer that is not displayed does not cover the pane", () => {
		const closedMenu = element({ left: 450, top: 50, width: 200, height: 200 });
		closedMenu.style.display = "none";
		document.body.append(closedMenu);
		try {
			expect(
				isPaneCovered(
					doc([app, closedMenu], () => placeholder),
					placeholder,
					box,
					[app],
				),
			).toBe(false);
		} finally {
			closedMenu.remove();
		}
	});

	test("a zero-size portal wrapper is measured by its content", () => {
		const wrapper = element({ left: 0, top: 0, width: 0, height: 0 });
		wrapper.append(element({ left: 150, top: 150, width: 100, height: 100 }));
		expect(
			isPaneCovered(
				doc([app, wrapper], () => placeholder),
				placeholder,
				box,
				[app],
			),
		).toBe(true);
	});
});
