import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const iosDir = join(import.meta.dir, "ios");
const read = (file: string) => readFileSync(join(iosDir, file), "utf8");

test("the Composer pod does not link PostHog", () => {
	const podspec = read("Composer.podspec");
	expect(podspec).not.toMatch(
		/s\.dependency\s+'(PostHog|posthog-react-native-plugin)'/,
	);
	expect(podspec).not.toMatch(/^\s*spm_dependency\(/m);

	const importsPostHog = readdirSync(iosDir)
		.filter((file) => file.endsWith(".swift"))
		.filter((file) => /^import PostHog$/m.test(read(file)));
	expect(importsPostHog).toEqual([]);
});
