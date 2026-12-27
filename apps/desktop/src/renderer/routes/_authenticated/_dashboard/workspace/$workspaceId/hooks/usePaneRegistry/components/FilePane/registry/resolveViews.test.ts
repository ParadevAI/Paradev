import { describe, expect, test } from "bun:test";
import { orderForToggle, pickDefaultView, resolveViews } from "./resolveViews";

describe("HTML file views", () => {
	test.each([
		"index.html",
		"page.HTM",
	])("%s opens in preview with a code toggle", (path) => {
		const views = resolveViews(path, { isBinary: false });
		expect(pickDefaultView(views)?.id).toBe("html-preview");
		expect(orderForToggle(views).map((view) => view.id)).toEqual([
			"code",
			"html-preview",
		]);
	});

	test("binary files with an HTML extension only show the warning", () => {
		const views = resolveViews("index.html", { isBinary: true });
		expect(views.map((view) => view.id)).toEqual(["binary-warning"]);
	});
});
