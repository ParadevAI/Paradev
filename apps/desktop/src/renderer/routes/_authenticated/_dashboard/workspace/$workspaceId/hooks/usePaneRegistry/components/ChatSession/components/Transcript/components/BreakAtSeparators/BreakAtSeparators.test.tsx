import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BreakAtSeparators } from "./BreakAtSeparators";

const render = (text: string) =>
	renderToStaticMarkup(<BreakAtSeparators text={text} />).replaceAll(
		"<wbr/>",
		"|",
	);

describe("BreakAtSeparators", () => {
	it("marks breaks after separators only, adds no characters, and skips huge tokens", () => {
		const path =
			"Open /src/my_app/Worktree.ts now, e.g. C:\\x\\y 请查看/src/文件";
		expect(render(path)).toBe(
			"Open /src/|my_app/|Worktree.ts now, e.g. C:\\|x\\|y 请查看/|src/|文件",
		);
		expect(
			renderToStaticMarkup(<BreakAtSeparators text={path} />).replace(
				/<[^>]+>/g,
				"",
			),
		).toBe(path);
		expect(render("https://example.com/a?b=1&c=2")).toBe(
			"https://example.com/|a?|b=|1&amp;|c=|2",
		);
		expect(render("x=1&y=2")).toBe("x=1&amp;y=2");
		const huge = "ab/".repeat(2000);
		expect(render(huge)).toBe(huge);
	});
});
