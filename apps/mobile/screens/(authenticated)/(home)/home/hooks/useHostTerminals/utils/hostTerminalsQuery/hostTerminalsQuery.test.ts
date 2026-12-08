import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import {
	environmentManager,
	QueryClient,
	QueryObserver,
} from "@tanstack/react-query";
import { hostTerminalsQueryOptions } from "./hostTerminalsQuery";

const INTERVAL = 1_000;

// Without a window, react-query runs as on a server and never polls.
beforeEach(() => {
	environmentManager.setIsServer(() => false);
	jest.useFakeTimers();
});
afterEach(() => {
	jest.useRealTimers();
	environmentManager.setIsServer(() => typeof window === "undefined");
});

async function advance(ms: number) {
	jest.advanceTimersByTime(ms);
	for (let i = 0; i < 5; i++) await Promise.resolve();
}

async function intervals(count: number) {
	for (let i = 0; i < count; i++) await advance(INTERVAL);
}

function subscriber(client: QueryClient, workspaceId?: string) {
	let calls = 0;
	const options = (polling: boolean) =>
		hostTerminalsQueryOptions({
			machineId: "m1",
			workspaceId,
			refetchIntervalMs: INTERVAL,
			polling,
			queryFn: async () => {
				calls++;
				return { sessions: [] };
			},
		});
	const observer = new QueryObserver(client, options(true));
	const unsubscribe = observer.subscribe(() => {});
	return {
		calls: () => calls,
		cover: () => observer.setOptions(options(false)),
		uncover: () => observer.setOptions(options(true)),
		unsubscribe,
	};
}

test("a covered Home stops asking, the open workspace asks once per interval, and Home asks at once when uncovered", async () => {
	const client = new QueryClient();
	const home = subscriber(client);
	await advance(0);
	expect(home.calls()).toBe(1);

	home.cover();
	const workspace = subscriber(client, "w1");
	await advance(0);
	await intervals(3);
	expect(home.calls()).toBe(1);
	expect(workspace.calls()).toBe(4);

	workspace.unsubscribe();
	home.uncover();
	await advance(0);
	expect(home.calls()).toBe(2);
	home.unsubscribe();
	client.clear();
});
