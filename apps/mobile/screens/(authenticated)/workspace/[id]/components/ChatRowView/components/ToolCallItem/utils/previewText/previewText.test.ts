import { expect, test } from "bun:test";
import { previewText } from "./previewText";

const lines = Array.from({ length: 300 }, (_, index) => `line ${index + 1}`);
const text = lines.join("\n");

test("shows the first or the last lines, then more on each step, up to all", () => {
	expect(previewText(text, "start", 0)).toBe(lines.slice(0, 40).join("\n"));
	expect(previewText(text, "end", 0)).toBe(lines.slice(-40).join("\n"));
	expect(previewText(text, "end", 1)).toBe(lines.slice(-240).join("\n"));
	expect(previewText(text, "start", 2)).toBe(text);
	expect(previewText(text, "end", 2)).toBe(text);
});

test("one very long line is bounded too", () => {
	const minified = `${"a".repeat(9_000)}z`;
	expect(previewText(minified, "start", 0)).toHaveLength(4_000);
	expect(previewText(minified, "end", 0).endsWith("z")).toBe(true);
	expect(previewText(minified, "end", 1)).toBe(minified);
});

test("text that starts with a line break keeps its short form", () => {
	expect(previewText("\na", "end", 0)).toBe("\na");
	expect(previewText("", "start", 0)).toBe("");
});

test("each step adds the same amount, however large the text is", () => {
	const oneLine = "b".repeat(5_000_000);
	const manyLines = Array.from({ length: 100_000 }, () => "line").join("\n");
	for (const from of ["start", "end"] as const) {
		expect(previewText(oneLine, from, 3)).toHaveLength(64_000);
		expect(previewText(manyLines, from, 3).split("\n")).toHaveLength(640);
	}
});
