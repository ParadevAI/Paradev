import { describe, expect, mock, test } from "bun:test";
import { PRESENCE_CACHE_TTL_MS, readHostPresence } from "./presence";

const args = {
	userId: "user-1",
	organizationId: "org-1",
	machineIds: ["m-1", "m-2"],
};

function relay(hosts: Record<string, { online: boolean }> | null) {
	let time = 1_000;
	const deps = {
		mint: mock(async () => "server-token"),
		fetchPresence: mock(async () =>
			hosts
				? Object.fromEntries(
						Object.entries(hosts).map(([k, v]) => [
							k,
							{ ...v, lastSeenAt: null },
						]),
					)
				: null,
		),
		now: () => time,
		cache: new Map(),
	};
	return {
		deps,
		advance: (ms: number) => {
			time += ms;
		},
	};
}

describe("readHostPresence", () => {
	test("reads with a server-scoped token, so the relay does not call back per host", async () => {
		const { deps } = relay({ "org-1:m-1": { online: true } });

		const online = await readHostPresence(args, deps);

		expect(deps.mint).toHaveBeenCalledWith({
			userId: "user-1",
			organizationIds: ["org-1"],
			scope: "automation-presence",
			ttlSeconds: 60,
		});
		expect(deps.fetchPresence).toHaveBeenCalledWith("server-token", [
			"org-1:m-1",
			"org-1:m-2",
		]);
		expect(Object.fromEntries(online)).toEqual({ "m-1": true, "m-2": false });
	});

	test("answers a repeated read from the cache until it expires", async () => {
		const { deps, advance } = relay({ "org-1:m-1": { online: true } });

		await readHostPresence(args, deps);
		advance(PRESENCE_CACHE_TTL_MS - 1);
		const cached = await readHostPresence(args, deps);
		expect(deps.fetchPresence).toHaveBeenCalledTimes(1);
		expect(Object.fromEntries(cached)).toEqual({ "m-1": true, "m-2": false });

		advance(1);
		await readHostPresence(args, deps);
		expect(deps.fetchPresence).toHaveBeenCalledTimes(2);
	});

	test("asks the relay only for hosts it has not cached", async () => {
		const { deps } = relay({});

		await readHostPresence({ ...args, machineIds: ["m-1"] }, deps);
		await readHostPresence(args, deps);

		expect(deps.fetchPresence).toHaveBeenLastCalledWith("server-token", [
			"org-1:m-2",
		]);
	});

	test("treats a failed relay read as offline and does not cache it", async () => {
		const { deps } = relay(null);

		const online = await readHostPresence(args, deps);
		await readHostPresence(args, deps);

		expect(Object.fromEntries(online)).toEqual({ "m-1": false, "m-2": false });
		expect(deps.fetchPresence).toHaveBeenCalledTimes(2);
	});

	test("asks nothing for an empty list", async () => {
		const { deps } = relay({});
		await readHostPresence({ ...args, machineIds: [] }, deps);
		expect(deps.mint).not.toHaveBeenCalled();
		expect(deps.fetchPresence).not.toHaveBeenCalled();
	});
});
