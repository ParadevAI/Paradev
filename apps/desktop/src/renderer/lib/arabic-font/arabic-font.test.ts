import { describe, expect, test } from "bun:test";
import { withArabicFallback } from "./arabic-font";

describe("withArabicFallback", () => {
	test("goes before the generic tail", () => {
		expect(withArabicFallback("ui-monospace, Menlo, Consolas, monospace")).toBe(
			'ui-monospace, "IBM Plex Sans Arabic", Menlo, Consolas, monospace',
		);
	});

	test("goes after a named primary when the first generic comes later", () => {
		expect(withArabicFallback('"JetBrains Mono", Menlo, monospace')).toBe(
			'"JetBrains Mono", Menlo, "IBM Plex Sans Arabic", monospace',
		);
	});

	test("goes at the end when there is no generic family", () => {
		expect(withArabicFallback("Fira Code")).toBe(
			'Fira Code, "IBM Plex Sans Arabic"',
		);
	});

	test("keeps a comma inside a quoted name intact", () => {
		expect(withArabicFallback('"Odd, Font", monospace')).toBe(
			'"Odd, Font", "IBM Plex Sans Arabic", monospace',
		);
	});

	test("leaves a list that already has the font alone", () => {
		const value = "'IBM Plex Sans Arabic', monospace";
		expect(withArabicFallback(value)).toBe(value);
	});
});
