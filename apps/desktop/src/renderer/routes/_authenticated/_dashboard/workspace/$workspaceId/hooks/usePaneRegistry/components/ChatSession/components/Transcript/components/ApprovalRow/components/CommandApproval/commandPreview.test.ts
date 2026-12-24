import { expect, test } from "bun:test";
import { commandPreview } from "./commandPreview";

test("does not show a different command quoted in a warning", () => {
	const reason =
		"Dangerous rm operation on possibly-empty variable path: $dir/tmp in `rm -rf $dir/tmp`";
	expect(commandPreview("rm -rf $dir/cache", reason)).toEqual({
		preview: "rm -rf $dir/cache",
	});
});

test("keeps both ends of a multi-line command in the preview", () => {
	expect(commandPreview("bun install\nbun run build\ngit push").preview).toBe(
		"bun install … git push",
	);
});
