import { expect, test } from "bun:test";

test("the start button grows with a long branch name", async () => {
	const source = await Bun.file(
		new URL("./CloudWorkspaceFilesGoneState.tsx", import.meta.url),
	).text();
	const button = source.slice(source.indexOf("<Button"));
	expect(button).toMatch(/^<Button\s+className="[^"]*\bh-auto\b/);
	expect(button).toMatch(/<Text className="[^"]*\bshrink\b/);
});
