import { expect, test } from "bun:test";
import { dangerousDeletion } from "./dangerousDeletion";

const reason =
	"Dangerous rm operation on possibly-empty variable path: $dir/tmp in `rm -rf $dir/tmp` (rewrite it as a literal path)";

test("finds the deletion inside a longer command", () => {
	expect(
		dangerousDeletion("cd app && rm -rf $dir/tmp && git status", reason),
	).toEqual({ start: 10, text: "rm -rf $dir/tmp" });
});

test("does not point at a different or ambiguous deletion", () => {
	expect(dangerousDeletion("rm -rf $dir/cache", reason)).toBeUndefined();
	expect(
		dangerousDeletion("echo 'rm -rf $dir/tmp' && rm -rf $dir/tmp", reason),
	).toBeUndefined();
});

test("ignores any other reason", () => {
	expect(
		dangerousDeletion("rm -rf $dir/tmp", "Outside the workspace."),
	).toBeUndefined();
});
