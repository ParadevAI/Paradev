import { expect, test } from "bun:test";
import { desktopRetryDelayMs } from "./desktopRetryDelayMs";

test("retries a failed display only while its host is open, backing off from 1 s to 10 s, and never one that is connecting or connected", () => {
	expect(desktopRetryDelayMs("connected", true, 0)).toBeNull();
	expect(desktopRetryDelayMs("connecting", true, 0)).toBeNull();
	expect(desktopRetryDelayMs("error", false, 0)).toBeNull();
	expect(
		[0, 1, 2, 3, 4].map((n) => desktopRetryDelayMs("error", true, n)),
	).toEqual([1000, 2000, 4000, 8000, 10000]);
	expect(desktopRetryDelayMs("unavailable", true, 0)).toBe(1000);
});
