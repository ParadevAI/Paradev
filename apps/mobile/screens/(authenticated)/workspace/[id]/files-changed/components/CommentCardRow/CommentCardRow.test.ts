import { expect, test } from "bun:test";

test("a long file path gives way to the line changed badge", async () => {
	const source = await Bun.file(
		new URL("./CommentCardRow.tsx", import.meta.url),
	).text();
	const header = source.slice(0, source.indexOf("comment.path"));
	const pathText = header.slice(header.lastIndexOf("<Text"));
	expect(pathText).toMatch(/className="[^"]*\bshrink\b/);
});
