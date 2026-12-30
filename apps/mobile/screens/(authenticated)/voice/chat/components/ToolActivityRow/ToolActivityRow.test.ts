import { expect, test } from "bun:test";

test("a long subject wraps inside the chip", async () => {
	const source = await Bun.file(
		new URL("./ToolActivityRow.tsx", import.meta.url),
	).text();
	expect(source).toMatch(/<Text className="[^"]*\bshrink\b[^"]*">\s*\{label\}/);
});
