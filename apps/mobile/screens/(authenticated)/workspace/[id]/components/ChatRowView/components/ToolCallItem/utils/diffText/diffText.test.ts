import { expect, test } from "bun:test";
import { diffStats, diffText } from "./diffText";

const diff = (oldText: string | null, newText: string, deleted?: boolean) =>
	diffText({ type: "diff", path: "a.ts", oldText, newText, deleted });

test("an edit shows the removed and the added line with context", () => {
	expect(diff("a\nb\nc\n", "a\nB\nc\n")).toEqual({
		text: " a\n-b\n+B\n c",
		stats: { additions: 1, deletions: 1 },
	});
});

test("a new file is all added and a deleted file is all removed", () => {
	expect(diff(null, "a\nb\n")).toEqual({
		text: "+a\n+b",
		stats: { additions: 2, deletions: 0 },
	});
	expect(diff("a\nb\n", "", true)).toEqual({
		text: "-a\n-b",
		stats: { additions: 0, deletions: 2 },
	});
});

test("a rewrite too large to compare still shows both sides, without a count", () => {
	const side = (name: string) =>
		Array.from({ length: 600 }, (_, index) => `${name}${index}`).join("\n");
	const { text, stats } = diff(side("old"), side("new"));
	expect(stats).toBeNull();
	expect(text.startsWith("-old0\n")).toBe(true);
	expect(text.endsWith("\n+new599")).toBe(true);
});

test("the count of a file edited in several places covers every place", () => {
	const place = (oldText: string, newText: string) =>
		({ type: "diff", path: "a.ts", oldText, newText }) as const;
	expect(diffStats([place("a\n", "A\n"), place("b\n", "b\nc\nd\n")])).toEqual({
		additions: 3,
		deletions: 1,
	});
});
