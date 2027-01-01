import { afterEach, expect, test } from "bun:test";
import { useRunningTasksStore } from "./runningTasksStore";

afterEach(() => useRunningTasksStore.setState({ bySessionId: {} }));

test("a chat that has no running task left clears only its own list", () => {
	const { publish, clear } = useRunningTasksStore.getState();
	const running = { tasks: [], stop: async () => {} };
	publish("chat-1", running);
	publish("chat-2", running);
	clear("chat-1");
	expect(useRunningTasksStore.getState().bySessionId).toEqual({
		"chat-2": running,
	});
});
