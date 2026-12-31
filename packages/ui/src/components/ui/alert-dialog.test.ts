import { describe, expect, test } from "bun:test";

import {
	alertDialogContentClassName,
	alertDialogHeaderClassName,
	alertDialogTitleClassName,
} from "./alert-dialog";

// Reproduces github.com/superset/issues/4605: a long workspace name (e.g. a
// pasted Claude Code conversation) makes the close-workspace modal grow taller
// than the viewport. Without a max-height + scroll on AlertDialogContent, the
// footer (Cancel / Hide / Delete) is clipped off-screen and the user has no
// way to dismiss the dialog short of quitting the app.
describe("alertDialogContentClassName", () => {
	test("caps height to the viewport so footers stay reachable", () => {
		expect(alertDialogContentClassName).toMatch(/\bmax-h-\[/);
	});

	test("scrolls overflowing content instead of clipping it", () => {
		expect(alertDialogContentClassName).toMatch(/\boverflow-y-(auto|scroll)\b/);
	});

	test("constrains the grid column without clipping horizontal overflow", () => {
		expect(alertDialogContentClassName).toContain("grid-cols-[minmax(0,1fr)]");
		expect(alertDialogContentClassName).not.toMatch(/\boverflow-x-hidden\b/);
	});
});

// Reproduces ParadevAI/Paradev#7682: AlertDialogContent is a CSS grid, so
// without min-w-0 on the header/title items, an unbreakable workspace name can
// expand the implicit grid track past the dialog width and clip the dialog.
describe("alertDialog wrapping classes", () => {
	test("header shrinks within the dialog grid column", () => {
		expect(alertDialogHeaderClassName).toMatch(/\bmin-w-0\b/);
	});

	test("title shrinks and wraps unbreakable tokens", () => {
		expect(alertDialogTitleClassName).toMatch(/\bmin-w-0\b/);
		expect(alertDialogTitleClassName).toContain("[overflow-wrap:anywhere]");
	});
});
