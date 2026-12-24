import { afterEach, expect, mock, test } from "bun:test";
import { getAuthToken, setAuthToken } from "renderer/lib/auth-client";
import {
	hashPayload,
	INITIAL_AUTO_PUBLISH_STATE,
	isPublishDue,
} from "./autoPublishSchedule";
import {
	captureJoinScope,
	clearAutoPublishState,
	disconnectHost,
	joinLeaderboard,
	leaveLeaderboard,
	publishBackfill,
	readAutoPublishState,
	writeAutoPublishState,
} from "./autoPublishState";
import { createAutoPublisher } from "./useLeaderboardAutoPublish";

const host = {
	handle: "me",
	activeHostUrl: "http://localhost",
	machineId: "mac",
};
const backfill = {
	...INITIAL_AUTO_PUBLISH_STATE,
	handle: host.handle,
	pendingBackfill: true,
};
afterEach(clearAutoPublishState);

test("leaving while scanning stops the old publish before it sends usage", async () => {
	const controller = new AbortController();
	const scanning = Promise.withResolvers<void>();
	const publish = mock(async () => ({ awarded: [], written: 0, days: 0 }));
	const run = createAutoPublisher({
		...host,
		signal: controller.signal,
		build: async () => {
			scanning.resolve();
			return { days: [], factoryDays: [] };
		},
		publish,
	});
	const pending = run();
	await scanning.promise;
	controller.abort();
	await pending;
	expect(publish).not.toHaveBeenCalled();
	expect(readAutoPublishState(host.handle)).toEqual(INITIAL_AUTO_PUBLISH_STATE);
});

test("a failed request cannot put retry state back after leaving", async () => {
	const controller = new AbortController();
	writeAutoPublishState(backfill);
	const run = createAutoPublisher({
		...host,
		signal: controller.signal,
		build: async () => ({ days: [], factoryDays: [] }),
		publish: async () => {
			clearAutoPublishState();
			controller.abort();
			throw new Error("no longer participating");
		},
	});
	await run();
	expect(readAutoPublishState(host.handle)).toEqual(INITIAL_AUTO_PUBLISH_STATE);
});

test("a retry survives a reload without scanning again", async () => {
	writeAutoPublishState(backfill);
	const build = mock(async () => {
		throw new Error("offline");
	});
	const options = { ...host, signal: new AbortController().signal, build };
	await createAutoPublisher(options)();
	const state = readAutoPublishState(host.handle);
	expect(state.pendingBackfill).toBe(true);
	expect(isPublishDue(state, Date.now())).toBe(false);
	await createAutoPublisher(options)();
	expect(build).toHaveBeenCalledTimes(1);
});

test("a storage quota error still backs off across publishers", async () => {
	const setItem = localStorage.setItem;
	const build = mock(async () => {
		throw new Error("offline");
	});
	const options = { ...host, signal: new AbortController().signal, build };
	try {
		localStorage.setItem = () => {
			throw new Error("quota");
		};
		await createAutoPublisher(options)();
		await createAutoPublisher(options)();
		expect(build).toHaveBeenCalledTimes(1);
	} finally {
		localStorage.setItem = setItem;
	}
});

test("a replacement host waits for a sent publish to settle", async () => {
	const controller = new AbortController();
	const started = Promise.withResolvers<void>();
	const finish = Promise.withResolvers<void>();
	const order: string[] = [];
	const build = async () => ({ days: [], factoryDays: [] });
	const old = createAutoPublisher({
		...host,
		signal: controller.signal,
		build,
		publish: async () => {
			started.resolve();
			await finish.promise;
			order.push("old");
			return { awarded: [], days: 0, written: 0 };
		},
	})();
	await started.promise;
	controller.abort();
	const replacement = createAutoPublisher({
		...host,
		signal: new AbortController().signal,
		build,
		publish: async () => {
			order.push("new");
			return { awarded: [], days: 0, written: 0 };
		},
	})();
	finish.resolve();
	await Promise.all([old, replacement]);
	expect(order).toEqual(["old", "new"]);
});

test("a failed join cannot overwrite a new membership with the same handle", async () => {
	const started = Promise.withResolvers<void>();
	const backfill = Promise.withResolvers<number>();
	const old = publishBackfill(host.handle, () => {
		started.resolve();
		return backfill.promise;
	});
	await started.promise;
	clearAutoPublishState();
	await publishBackfill(host.handle);
	backfill.reject(new Error("offline"));
	expect((await old).signal.aborted).toBe(true);
	expect(readAutoPublishState(host.handle).retry).toBeUndefined();
});

test("a background check waits for the join and honors its retry deadline", async () => {
	const joining = publishBackfill(host.handle, async () => {
		throw new Error("offline");
	});
	const build = mock(async () => ({ days: [], factoryDays: [] }));
	const run = createAutoPublisher({
		...host,
		signal: new AbortController().signal,
		build,
	});
	await Promise.all([joining, run()]);
	expect(build).not.toHaveBeenCalled();
	expect(readAutoPublishState(host.handle).retry?.delayMs).toBe(15 * 60_000);
});

test("a mounted publisher resumes on a new membership with the same handle", async () => {
	const build = mock(async () => ({ days: [], factoryDays: [] }));
	const run = createAutoPublisher({
		...host,
		signal: new AbortController().signal,
		build,
	});
	clearAutoPublishState();
	await run();
	await publishBackfill("other");
	await run();
	expect(build).not.toHaveBeenCalled();
	await publishBackfill(host.handle);
	await run();
	expect(build).toHaveBeenCalledTimes(1);
});

test("a reconnect repairs a sent change even when usage returns to the previous totals", async () => {
	const day = {
		day: "2026-12-22",
		sessions: 1,
		parallelSessions: 0,
		agentPrsMerged: 0,
	};
	const original = { days: [], factoryDays: [day] };
	writeAutoPublishState({
		...INITIAL_AUTO_PUBLISH_STATE,
		handle: host.handle,
		lastPayloadHash: hashPayload(original),
	});
	const controller = new AbortController();
	await createAutoPublisher({
		...host,
		signal: controller.signal,
		build: async () => ({ days: [], factoryDays: [{ ...day, sessions: 2 }] }),
		publish: async () => {
			controller.abort();
			return { awarded: [], written: 1, days: 1 };
		},
	})();
	const repair = mock(async () => ({ awarded: [], written: 1, days: 1 }));
	await createAutoPublisher({
		...host,
		signal: new AbortController().signal,
		build: async () => original,
		publish: repair,
	})();
	expect(repair).toHaveBeenCalledTimes(1);
});

test("a delayed join response cannot replace a newer membership", async () => {
	const stale = captureJoinScope();
	clearAutoPublishState();
	const current = await publishBackfill("new");
	await publishBackfill("old", undefined, stale);
	expect(current.signal.aborted).toBe(false);
	expect(readAutoPublishState("new").pendingBackfill).toBe(true);
});

test("disconnecting during join keeps the backfill pending for the next host", async () => {
	const scope = captureJoinScope();
	await publishBackfill(
		host.handle,
		async () => {
			disconnectHost();
			return 1;
		},
		scope,
	);
	expect(readAutoPublishState(host.handle).pendingBackfill).toBe(true);
});

test("overlapping joins publish for the final server handle", async () => {
	const first = Promise.withResolvers<void>();
	const order: string[] = [];
	const one = joinLeaderboard("one", async () => {
		await first.promise;
		order.push("one");
	});
	const two = joinLeaderboard("two", async () => order.push("two"));
	first.resolve();
	await Promise.all([one, two]);
	expect(order).toEqual(["one", "two"]);
	expect(readAutoPublishState("two").pendingBackfill).toBe(true);
});

test("a slow leave cannot clear a later join", async () => {
	const leave = Promise.withResolvers<void>();
	const leaving = leaveLeaderboard(() => leave.promise);
	const rejoining = joinLeaderboard(host.handle, async () => {});
	leave.resolve();
	await leaving;
	expect((await rejoining).signal.aborted).toBe(false);
	expect(readAutoPublishState(host.handle).pendingBackfill).toBe(true);
});

test("a queued join cannot publish under a different account", async () => {
	const token = getAuthToken();
	try {
		setAuthToken("first");
		const slow = Promise.withResolvers<void>();
		const started = Promise.withResolvers<void>();
		const first = joinLeaderboard("first", () => {
			started.resolve();
			return slow.promise;
		});
		await started.promise;
		const join = mock(async () => {});
		const queued = joinLeaderboard("queued", join);
		setAuthToken("second");
		slow.resolve();
		await Promise.allSettled([first, queued]);
		expect(join).not.toHaveBeenCalled();
		expect(readAutoPublishState("first").pendingBackfill).toBe(false);
	} finally {
		setAuthToken(token);
	}
});

test("an outstanding join cannot restore the profile after leave", async () => {
	const response = Promise.withResolvers<void>();
	const started = Promise.withResolvers<void>();
	const order: string[] = [];
	const joining = joinLeaderboard("one", async () => {
		started.resolve();
		await response.promise;
		order.push("acknowledged");
	});
	await started.promise;
	const leaving = leaveLeaderboard(async () => order.push("leave"));
	response.resolve();
	await Promise.allSettled([joining, leaving]);
	expect(order).toEqual(["acknowledged", "leave"]);
	expect(readAutoPublishState("one").pendingBackfill).toBe(false);
});

test("a queued leave cannot delete a different account's usage", async () => {
	const token = getAuthToken();
	try {
		setAuthToken("first");
		const remove = mock(async () => {});
		const leaving = leaveLeaderboard(remove);
		setAuthToken("second");
		await expect(leaving).rejects.toMatchObject({ name: "AbortError" });
		expect(remove).not.toHaveBeenCalled();
	} finally {
		setAuthToken(token);
	}
});

test("changing accounts during a scan stops the upload", async () => {
	const token = getAuthToken();
	try {
		setAuthToken("first");
		const publish = mock(async () => ({ awarded: [], written: 0, days: 0 }));
		await createAutoPublisher({
			...host,
			signal: new AbortController().signal,
			publish,
			build: async () => {
				setAuthToken("second");
				return { days: [], factoryDays: [] };
			},
		})();
		expect(publish).not.toHaveBeenCalled();
	} finally {
		setAuthToken(token);
	}
});

test("a failed leave preserves the accepted join's pending history", async () => {
	const response = Promise.withResolvers<void>();
	const started = Promise.withResolvers<void>();
	const joining = joinLeaderboard(host.handle, () => {
		started.resolve();
		return response.promise;
	});
	await started.promise;
	const leaving = leaveLeaderboard(async () => {
		throw new Error("offline");
	});
	response.resolve();
	await Promise.allSettled([joining, leaving]);
	expect(readAutoPublishState(host.handle).pendingBackfill).toBe(true);
});

test("a second failed leave cannot prevent cleanup from the first", async () => {
	await publishBackfill(host.handle);
	const response = Promise.withResolvers<void>();
	const started = Promise.withResolvers<void>();
	const first = leaveLeaderboard(() => {
		started.resolve();
		return response.promise;
	});
	await started.promise;
	const second = leaveLeaderboard(async () => {
		throw new Error("offline");
	});
	response.resolve();
	await Promise.allSettled([first, second]);
	expect(readAutoPublishState(host.handle)).toEqual(INITIAL_AUTO_PUBLISH_STATE);
});
