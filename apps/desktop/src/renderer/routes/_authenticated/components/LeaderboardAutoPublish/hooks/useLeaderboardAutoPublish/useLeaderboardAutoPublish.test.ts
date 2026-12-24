import { afterEach, expect, mock, test } from "bun:test";
import {
	INITIAL_AUTO_PUBLISH_STATE,
	isPublishDue,
} from "./autoPublishSchedule";
import {
	clearAutoPublishState,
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
	const publish = mock(async () => ({ awarded: [], written: 0, days: 0 }));
	const run = createAutoPublisher({
		...host,
		signal: controller.signal,
		build: async () => ({ days: [], factoryDays: [] }),
		publish,
	});
	const pending = run();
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
