import { expect, test } from "bun:test";
import { desktopRetryDelayMs } from "./desktopRetryDelayMs";

test("backs off a failed display from 1 s to 10 s while its host is open, then stops; never one that is connecting, connected or has no session", () => {
	expect(desktopRetryDelayMs("connected", true, 0)).toBeNull();
	expect(desktopRetryDelayMs("connecting", true, 0)).toBeNull();
	expect(desktopRetryDelayMs("unavailable", true, 0)).toBeNull();
	expect(desktopRetryDelayMs("error", false, 0)).toBeNull();
	expect(
		[0, 1, 2, 3, 4, 5, 6, 7].map((n) => desktopRetryDelayMs("error", true, n)),
	).toEqual([1000, 2000, 4000, 8000, 10000, 10000, 10000, null]);
});
