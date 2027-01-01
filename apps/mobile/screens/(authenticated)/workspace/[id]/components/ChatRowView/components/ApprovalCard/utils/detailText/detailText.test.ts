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

test("bounds the collapsed preview and keeps the complete removal and replacement on expansion", () => {
	const oldText = "abc\n".repeat(20000);
	const change = [{ ...edit, oldText, newText: `${oldText}added\n` }];
	const preview = detailText(change, 601);
	const expanded = detailText(change);
	expect(preview.slice(0, 601)).toEqual(expanded.slice(0, 601));
	expect(preview.length).toBeLessThan(1300);
	expect(expanded).toContain("-abc");
	expect(expanded).toEndWith("+added");
});

test("shows a removed final newline even when a file is too long for a compact diff", () => {
	const oldText = "foo\n".repeat(9000);
	const change = [{ ...edit, oldText, newText: oldText.slice(0, -1) }];
	expect(detailText(change)).toEndWith("+foo\n\\ No newline at end of file");
	expect(detailText(change, 601)).not.toContain("No newline");
});

test("shows what a command already printed", () => {
	const run = { type: "terminal", command: "bun run db:migrate" } as const;
	expect(detailText([{ ...run, output: "Applying 0042" }])).toBe(
		"$ bun run db:migrate\nApplying 0042",
	);
	expect(detailText([{ ...run, output: "" }])).toBe("$ bun run db:migrate");
});
