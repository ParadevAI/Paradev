import { expect, test } from "bun:test";
import { detailText } from "./detailText";

const edit = {
	type: "diff",
	path: "note.txt",
	oldText: "old\n",
	newText: "new\n",
} as const;

test("shows the removed lines alongside the replacement", () => {
	expect(detailText([edit])).toBe("note.txt\n-old\n+new");
});

test("distinguishes a deleted file from an emptied one", () => {
	const empty = { ...edit, newText: "" };
	expect(detailText([empty])).toBe("note.txt\n-old");
	expect(detailText([{ ...empty, deleted: true }])).toBe(
		"--- note.txt\n+++ /dev/null\n-old",
	);
});

test("keeps both sides of a large replacement", () => {
	const text = detailText([
		{ ...edit, oldText: "old\r\n".repeat(501), newText: "new\n".repeat(501) },
	]);
	expect(text.split("\n")).toHaveLength(1003);
	expect(text).not.toContain("\r");
	expect(text).toContain("-old");
	expect(text).toContain("+new");
});
