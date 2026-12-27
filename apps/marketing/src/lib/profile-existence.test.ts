import { describe, expect, test } from "bun:test";
import { createProfileExistence } from "./profile-existence";

function setup(options: {
	handles?: () => Promise<readonly string[]>;
	exists?: (handle: string) => Promise<boolean>;
}) {
	let time = 0;
	const calls = { list: 0, lookup: [] as string[] };
	const state = createProfileExistence({
		listHandles: async () => {
			calls.list += 1;
			return (options.handles ?? (async () => ["kiet", "Satya"]))();
		},
		lookup: async (handle) => {
			calls.lookup.push(handle);
			return (options.exists ?? (async () => false))(handle);
		},
		refreshMs: 100,
		retryMs: 10,
		lookupTtlMs: 100,
		now: () => time,
	});
	return {
		state,
		calls,
		advance: (ms: number) => {
			time += ms;
		},
	};
}

describe("createProfileExistence", () => {
	test("answers listed handles from one list call", async () => {
		const { state, calls } = setup({});
		expect(await state("kiet")).toBe("found");
		expect(await state("satya")).toBe("found");
		expect(calls).toEqual({ list: 1, lookup: [] });
	});

	test("checks a handle missing from the list once, and caches the answer", async () => {
		const { state, calls, advance } = setup({
			exists: async (handle) => handle === "new-user",
		});
		expect(await state("faq")).toBe("missing");
		expect(await state("faq")).toBe("missing");
		expect(await state("new-user")).toBe("found");
		expect(await state("new-user")).toBe("found");
		expect(calls.lookup).toEqual(["faq", "new-user"]);

		advance(101);
		expect(await state("faq")).toBe("missing");
		expect(calls.lookup).toEqual(["faq", "new-user", "faq"]);
	});

	test("serves the old list while a refresh runs", async () => {
		let release: (handles: string[]) => void = () => {};
		let first = true;
		const { state, calls, advance } = setup({
			handles: async () => {
				if (first) {
					first = false;
					return ["kiet"];
				}
				return new Promise((resolve) => {
					release = resolve;
				});
			},
		});
		expect(await state("kiet")).toBe("found");

		advance(101);
		expect(await state("kiet")).toBe("found");
		expect(await state("kiet")).toBe("found");
		expect(calls.list).toBe(2);

		release(["kiet", "avi"]);
		await Bun.sleep(0);
		expect(await state("avi")).toBe("found");
		expect(calls.lookup).toEqual([]);
	});

	test("fails open when the list cannot load, and retries after a delay", async () => {
		let fail = true;
		const { state, calls, advance } = setup({
			handles: async () => {
				if (fail) throw new Error("timeout");
				return ["kiet"];
			},
		});
		expect(await state("kiet")).toBe("unknown");
		expect(await state("faq")).toBe("unknown");
		expect(calls).toEqual({ list: 1, lookup: [] });

		fail = false;
		advance(11);
		expect(await state("kiet")).toBe("found");
		expect(calls.list).toBe(2);
	});

	test("reports a failed single lookup as unknown and does not cache it", async () => {
		let fail = true;
		const { state } = setup({
			exists: async () => {
				if (fail) throw new Error("rate limited");
				return true;
			},
		});
		expect(await state("new-user")).toBe("unknown");
		fail = false;
		expect(await state("new-user")).toBe("found");
	});
});
