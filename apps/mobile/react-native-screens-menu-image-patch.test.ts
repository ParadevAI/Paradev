import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Guards the menu image hunk of the react-native-screens bun patch
// (patches/README.md). Without it a release build shows no agent logos in the
// Sessions menu. If this fails after a bump, re-apply the hunk; do NOT delete
// the test.
test("a bundled image loads before the header menu is built", () => {
	const source = readFileSync(
		join(
			import.meta.dir,
			"node_modules/react-native-screens/ios/helpers/image/RNSImageLoadingHelper.mm",
		),
		"utf8",
	);
	expect(source).toContain(
		"BOOL loadsSynchronously = imageSource.request.URL.isFileURL;",
	);
});

test("a header rebuild reuses each menu image it already read", () => {
	const source = readFileSync(
		join(
			import.meta.dir,
			"node_modules/react-native-screens/ios/helpers/image/RNSImageLoadingHelper.mm",
		),
		"utf8",
	);
	expect(source).toContain("UIImage *image = [images objectForKey:key];");
});
