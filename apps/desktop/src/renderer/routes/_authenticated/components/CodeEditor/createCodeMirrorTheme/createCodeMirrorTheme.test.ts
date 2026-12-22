import { expect, test } from "bun:test";
import { darkTheme, lightTheme } from "shared/themes";
import { createCodeMirrorTheme } from "./createCodeMirrorTheme";

test("reopening an editor reuses the theme even after an inline editor mounts", () => {
	const theme = createCodeMirrorTheme(darkTheme, { fontSize: 14 }, true);
	expect(createCodeMirrorTheme(darkTheme, { fontSize: 14 }, false)).not.toBe(
		theme,
	);
	expect(createCodeMirrorTheme(darkTheme, { fontSize: 14 }, true)).toBe(theme);
});

test("changing font settings or colors creates a new editor theme", () => {
	const original = createCodeMirrorTheme(darkTheme, { fontSize: 13 }, true);
	const larger = createCodeMirrorTheme(darkTheme, { fontSize: 16 }, true);
	expect(larger).not.toBe(original);
	expect(createCodeMirrorTheme(lightTheme, { fontSize: 16 }, true)).not.toBe(
		larger,
	);
});

test("switching back to a previous theme and font size reuses the installed rules", () => {
	const original = createCodeMirrorTheme(darkTheme, { fontSize: 14 }, true);
	createCodeMirrorTheme(lightTheme, { fontSize: 14 }, true);
	createCodeMirrorTheme(darkTheme, { fontSize: 16 }, true);
	expect(createCodeMirrorTheme(darkTheme, { fontSize: 14 }, true)).toBe(
		original,
	);
});
