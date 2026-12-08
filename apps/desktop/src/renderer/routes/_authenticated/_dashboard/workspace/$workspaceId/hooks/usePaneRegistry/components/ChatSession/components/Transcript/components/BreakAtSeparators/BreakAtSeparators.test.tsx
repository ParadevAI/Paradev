import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BreakAtSeparators } from "./BreakAtSeparators";

const render = (text: string) =>
	renderToStaticMarkup(<BreakAtSeparators text={text} />)
		.replaceAll('<span class="whitespace-nowrap">', "[")
		.replaceAll("</span>", "]")
		.replaceAll("<wbr/>", "|");

describe("BreakAtSeparators", () => {
	it("breaks after separators, keeps each separator with its last characters, and adds no characters", () => {
		const path =
			"Open /src/my_app/Worktree.ts now, e.g. C:\\x\\y 请查看/src/文件";
		expect(render(path)).toBe(
			"Open /[src/]|my_[app/]|Worktree.ts now, e.g. [C:\\]|[x\\]|y [请查看/]|[src/]|文件",
		);
		expect(
			renderToStaticMarkup(<BreakAtSeparators text={path} />).replace(
				/<[^>]+>/g,
				"",
			),
		).toBe(path);
		expect(render("https://example.com/a?b=1&c=2")).toBe(
			"https://example.[com/]|[a?]|[b=]|[1&amp;]|[c=]|2",
		);
		expect(render("x=1&y=2")).toBe("x=1&amp;y=2");
		const huge = "ab/".repeat(2000);
		expect(render(huge)).toBe(huge);
	});
});
