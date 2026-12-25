import { describe, expect, it } from "bun:test";
import { waitForHydration } from "./waitForHydration";

type TestState = {
	hasHydrated: boolean;
	modeByAgent: Record<string, string>;
};

function makeStore(initial: TestState) {
	let state = initial;
	const listeners = new Set<(next: TestState) => void>();
	return {
		getState: () => state,
		subscribe: (listener: (next: TestState) => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		setState: (patch: Partial<TestState>) => {
			state = { ...state, ...patch };
			for (const listener of [...listeners]) listener(state);
		},
		listenerCount: () => listeners.size,
	};
}

describe("waitForHydration", () => {
	it("returns at once when already hydrated", async () => {
		const store = makeStore({
			hasHydrated: true,
			modeByAgent: { fx: "ask" },
		});
		const resolved = await waitForHydration(store);
		expect(resolved.modeByAgent).toEqual({ fx: "ask" });
		expect(store.listenerCount()).toBe(0);
	});

	it("waits until hasHydrated becomes true and returns the hydrated value", async () => {
		const store = makeStore({
			hasHydrated: false,
			modeByAgent: {},
		});
		let settled: TestState | null = null;
		const pending = waitForHydration(store).then((value) => {
			settled = value;
			return value;
		});

		store.setState({ modeByAgent: { fx: "ask" } });
		await Promise.resolve();
		expect(settled).toBeNull();

		store.setState({ hasHydrated: true });
		const resolved = await pending;
		expect(resolved.modeByAgent).toEqual({ fx: "ask" });
		expect(store.listenerCount()).toBe(0);
	});
});
