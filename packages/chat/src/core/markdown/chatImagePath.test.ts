import { expect, test } from "bun:test";
import { chatImagePath } from "./chatImagePath";

test("chat images accept worktree-relative raster paths", () => {
	expect(chatImagePath("plans/local/before.png")).toBe(
		"plans/local/before.png",
	);
	expect(chatImagePath("./screens/a%20b.JPG?v=2#preview")).toBe(
		"screens/a b.JPG",
	);
});

test("chat images reject external sources, traversal and non-images", () => {
	for (const source of [
		"https://example.com/a.png",
		"//server/a.png",
		"file:///a.png",
		"/a.png",
		"C:/a.png",
		"C:\\a.png",
		"\\\\server\\a.png",
		"~/a.png",
		"../a.png",
		"dir/../a.png",
		"%2e%2e%2fa.png",
		"%252e%252e/a.png",
		"dir%5c..%5ca.png",
		"%2fetc/a.png",
		"bad%xx.png",
		"a%00.png",
		"run.svg",
		"notes.md",
	])
		expect(chatImagePath(source)).toBeNull();
});
