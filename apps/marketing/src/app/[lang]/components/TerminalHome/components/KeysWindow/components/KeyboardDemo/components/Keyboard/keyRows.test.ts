import { describe, expect, test } from "bun:test";
import { keyRows, PHONE_ROW_WIDTH, ROW_WIDTH } from "./keyRows";

describe("keyRows", () => {
	test.each(["mac", "linux"] as const)("fills every row of %s", (keymap) => {
		for (const row of keyRows(keymap)) {
			const width = row.reduce((sum, key) => sum + key.width, 0);
			const phoneWidth = row.reduce(
				(sum, key) => sum + (key.phoneWidth ?? 0),
				0,
			);
			expect(width).toBe(ROW_WIDTH);
			expect(phoneWidth).toBe(PHONE_ROW_WIDTH);
		}
	});
});
