import { expect, test } from "bun:test";
import { lineAt } from "./lineAt";

const lines = [
	{ text: "cd apps &&\n", y: 0 },
	{ text: "rm -rf ", y: 16 },
	{ text: "$dir/tmp", y: 32 },
];

test("finds the wrapped line a character is on", () => {
	expect(lineAt(lines, 0)?.y).toBe(0);
	expect(lineAt(lines, 11)?.y).toBe(16);
	expect(lineAt(lines, 25)?.y).toBe(32);
	expect(lineAt(lines, 26)).toBeUndefined();
});
