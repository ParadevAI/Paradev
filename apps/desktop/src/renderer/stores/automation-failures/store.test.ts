import { beforeEach, describe, expect, it } from "bun:test";
import {
	activeFailures,
	type Failure,
	isUnseen,
	mergeWatermarks,
	useAutomationFailuresStore,
} from "./store";

const failure = (at: number): Failure => ({
	automationId: "a",
	status: "dispatch_failed",
	at,
});
describe("automation failures store", () => {
	beforeEach(() => {
		useAutomationFailuresStore.setState({
			lastSeenFailureAt: 0,
			lastSeenMissedAt: undefined,
			seenOnPage: new Set(),
		});
	});

	it("advances the watermark to the newest acknowledged failure", () => {
		useAutomationFailuresStore
			.getState()
			.markFailuresSeen([failure(200)], [failure(200)]);
		expect(useAutomationFailuresStore.getState().lastSeenFailureAt).toBe(200);
	});

	it("is monotonic and ignores older acknowledgements", () => {
		const store = useAutomationFailuresStore.getState();
		store.markFailuresSeen([failure(200)], [failure(200)]);
		store.markFailuresSeen([failure(100)], [failure(100)]);
		expect(useAutomationFailuresStore.getState().lastSeenFailureAt).toBe(200);
		store.markFailuresSeen([failure(300)], [failure(300)]);
		expect(useAutomationFailuresStore.getState().lastSeenFailureAt).toBe(300);
	});

	it("keeps the same state reference when nothing changes", () => {
		const store = useAutomationFailuresStore.getState();
		store.markFailuresSeen([failure(200)], [failure(200)]);
		const before = useAutomationFailuresStore.getState();
		store.markFailuresSeen([failure(200)], [failure(200)]);
		expect(useAutomationFailuresStore.getState()).toBe(before);
	});

	it("excludes archived automations whose runs cannot appear in history", () => {
		const archived = { ...failure(200), automationId: "archived" };
		const active = failure(100);
		expect(activeFailures([archived, active], [{ id: "a" }])).toEqual([active]);
	});

	it("keeps the alert and records shown runs while membership is unavailable", () => {
		const latest = activeFailures([failure(200)], undefined);
		expect(latest).toEqual([failure(200)]);
		useAutomationFailuresStore
			.getState()
			.markFailuresSeen(latest, [failure(200)]);
		expect(isUnseen(useAutomationFailuresStore.getState(), failure(200))).toBe(
			false,
		);
	});

	it("persists a partial acknowledgement when the other automation is archived", () => {
		const older = { ...failure(100), automationId: "b" };
		const store = useAutomationFailuresStore.getState();
		store.markFailuresSeen([failure(200), older], [failure(200)]);
		store.markFailuresSeen([failure(200)], []);
		expect(useAutomationFailuresStore.getState().lastSeenFailureAt).toBe(200);
	});

	it("keeps each category's latest acknowledged timestamp across window writes", () => {
		expect(
			mergeWatermarks(
				{ lastSeenFailureAt: 10, lastSeenMissedAt: 200 },
				{ lastSeenFailureAt: 100, lastSeenMissedAt: 10 },
			),
		).toEqual({ lastSeenFailureAt: 100, lastSeenMissedAt: 200 });
	});

	it("keeps missed runs unread when only failed runs are shown", () => {
		const missed: Failure = {
			...failure(100),
			status: "skipped_offline",
			automationId: "b",
		};
		const runs = [failure(200), missed];
		useAutomationFailuresStore
			.getState()
			.markFailuresSeen(runs, [failure(200)]);
		const state = useAutomationFailuresStore.getState();
		expect(isUnseen(state, missed)).toBe(true);
		expect(isUnseen(state, failure(200))).toBe(false);
		state.markFailuresSeen(runs, [missed]);
		expect(isUnseen(useAutomationFailuresStore.getState(), missed)).toBe(false);
	});

	it("only acknowledges matching rows until older pages are loaded", () => {
		const older = { ...failure(100), automationId: "b" };
		const runs = [failure(200), older];
		useAutomationFailuresStore
			.getState()
			.markFailuresSeen(runs, [failure(200), failure(100)]);
		const state = useAutomationFailuresStore.getState();
		expect(isUnseen(state, older)).toBe(true);
		expect(isUnseen(state, failure(200))).toBe(false);
		state.markFailuresSeen(runs, runs);
		expect(useAutomationFailuresStore.getState().lastSeenFailureAt).toBe(200);
		expect(useAutomationFailuresStore.getState().seenOnPage.size).toBe(0);
	});
});
