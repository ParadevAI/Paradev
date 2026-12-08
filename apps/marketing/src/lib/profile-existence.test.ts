import { describe, expect, test } from "bun:test";
import { createProfileExistence } from "./profile-existence";

describe("createProfileExistence", () => {
	test("caches found and missing handles until the TTL ends", async () => {
		let time = 0;
		const calls: string[] = [];
		const state = createProfileExistence({
			lookup: async (handle) => {
				calls.push(handle);
				return handle === "kiet";
			},
			ttlMs: 10,
			now: () => time,
		});

		expect(await state("kiet")).toBe("found");
		expect(await state("faq")).toBe("missing");
		expect(await state("faq")).toBe("missing");
		expect(calls).toEqual(["kiet", "faq"]);

		time = 11;
		expect(await state("faq")).toBe("missing");
		expect(calls).toEqual(["kiet", "faq", "faq"]);
	});

	test("reports a failed lookup as unknown and does not cache it", async () => {
		let fail = true;
		const state = createProfileExistence({
			lookup: async () => {
				if (fail) throw new Error("rate limited");
				return true;
			},
		});

		expect(await state("kiet")).toBe("unknown");
		fail = false;
		expect(await state("kiet")).toBe("found");
	});

	test("drops the oldest entry when full", async () => {
		const calls: string[] = [];
		const state = createProfileExistence({
			lookup: async (handle) => {
				calls.push(handle);
				return true;
			},
			maxEntries: 2,
		});

		await state("a");
		await state("b");
		await state("c");
		await state("b");
		await state("a");
		expect(calls).toEqual(["a", "b", "c", "a"]);
	});
});
