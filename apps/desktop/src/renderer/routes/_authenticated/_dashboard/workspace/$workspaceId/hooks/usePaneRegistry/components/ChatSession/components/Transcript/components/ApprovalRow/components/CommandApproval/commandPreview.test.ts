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

test("keeps a short single line intact without a disclosure", () => {
	expect(commandPreview("bun test ").preview).toBe("bun test ");
});

test("shows the command between blank lines", () => {
	expect(commandPreview("\n  bun run build\n").preview).toBe("bun run build");
});

test("keeps the original warning for an ambiguous deletion", () => {
	const reason =
		"Dangerous rm operation on possibly-empty variable path: $dir/tmp in `rm -rf $dir/tmp`";
	expect(
		commandPreview("echo 'rm -rf $dir/tmp' && rm -rf $dir/tmp", reason)
			.deletion,
	).toBeUndefined();
});

test("bounds the excerpt without shortening the highlighted deletion", () => {
	const path = `$dir/${"build/".repeat(50)}tmp`;
	const text = `rm -rf ${path}`;
	const reason = `Dangerous rm operation on possibly-empty variable path: ${path} in \`${text}\``;
	const result = commandPreview(`cd packages && ${text} && git status`, reason);
	expect(result.preview.length).toBeLessThanOrEqual(96);
	expect(result.deletion?.text).toBe(text);
});
