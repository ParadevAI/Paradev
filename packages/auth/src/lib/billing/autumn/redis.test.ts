import { expect, spyOn, test } from "bun:test";
import { cacheReadRedis } from "./redis";

test("a cache read gives up at once on a network error and at its deadline on a hang", async () => {
	const fetchSpy = spyOn(globalThis, "fetch").mockRejectedValue(
		new Error("no network in tests"),
	);
	try {
		fetchSpy.mockRejectedValueOnce(new TypeError("fetch failed"));
		await expect(cacheReadRedis(20).get("billing:org:1")).rejects.toThrow(
			"fetch failed",
		);
		expect(fetchSpy).toHaveBeenCalledTimes(1);

		fetchSpy.mockImplementationOnce(
			((_url: string, init: RequestInit) =>
				new Promise((_resolve, reject) => {
					init.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					);
				})) as unknown as typeof fetch,
		);
		await expect(cacheReadRedis(20).get("billing:org:1")).rejects.toThrow();
		expect(fetchSpy).toHaveBeenCalledTimes(2);
	} finally {
		fetchSpy.mockRestore();
	}
});
