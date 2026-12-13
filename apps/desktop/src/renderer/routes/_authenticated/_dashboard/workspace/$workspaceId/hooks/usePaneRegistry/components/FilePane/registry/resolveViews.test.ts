import { expect, test } from "bun:test";
import { pickDefaultView, resolveViews } from "./resolveViews";

const viewIds = (filePath: string, isBinary = false) =>
	resolveViews(filePath, { isBinary }).map((view) => view.id);

test("an HTML file opens as code and offers a preview", () => {
	const views = resolveViews("out/report.html", { isBinary: false });
	expect(pickDefaultView(views)?.id).toBe("code");
	expect(views.map((view) => view.id)).toEqual(["code", "html-preview"]);
	expect(viewIds("out/REPORT.HTM")).toEqual(["code", "html-preview"]);
});

test("only text HTML files offer the HTML preview", () => {
	expect(viewIds("README.md")).toEqual(["markdown-preview", "code"]);
	expect(viewIds("src/index.ts")).toEqual(["code"]);
	expect(viewIds("out/report.html", true)).not.toContain("html-preview");
});
