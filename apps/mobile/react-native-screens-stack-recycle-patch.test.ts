import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Guards the recycle hunk of the react-native-screens bun patch
// (patches/README.md). Without it the app crashes when a stack unmounts during
// a push or pop. If this fails after a bump, check whether upstream fixed #5296
// before you re-apply the hunk.
test("a screen stack is invalidated, not recycled", () => {
	const source = readFileSync(
		join(
			import.meta.dir,
			"node_modules/react-native-screens/ios/RNSScreenStack.mm",
		),
		"utf8",
	);
	expect(source).toMatch(/\+ \(BOOL\)shouldBeRecycled\s*\{\s*return NO;/);
	expect(source).not.toContain("- (void)prepareForRecycle");
});
