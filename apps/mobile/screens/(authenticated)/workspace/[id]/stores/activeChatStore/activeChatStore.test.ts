import { afterEach, expect, mock, test } from "bun:test";
import type { UserMessage } from "@superset/chat/protocol";
import {
	type ActiveChat,
	selectActiveChatRunning,
	useActiveChatStore,
} from "./activeChatStore";

afterEach(() => useActiveChatStore.setState({ bySessionId: {} }));

function chat(overrides: Partial<ActiveChat> = {}): ActiveChat {
	const noop = () => {};
	return {
		modes: [],
		currentModeId: undefined,
		running: false,
		queued: [],
		queuePaused: false,
		queuePausedByLimit: false,
		configOptions: [],
		selectConfigOption: noop,
		queuePausedByShutdown: false,
		queuePausedByRecovery: false,
		queueControls: true,
		selectMode: noop,
		stop: noop,
		steerQueued: noop,
		removeQueued: noop,
		updateQueued: async () => true,
		clearQueued: noop,
		resumeQueue: noop,
		...overrides,
	};
}

function queuedPrompt(id: string): UserMessage {
	return {
		id,
		kind: "user_message",
		startedAtMs: 1,
		content: [{ type: "text", text: id }],
		queued: true,
	};
}

test("the running selection changes only when the chat starts or stops", () => {
	const select = selectActiveChatRunning("s");
	const seen: boolean[] = [];
	let last = select(useActiveChatStore.getState());
	const unsubscribe = useActiveChatStore.subscribe((state) => {
		const next = select(state);
		if (!Object.is(next, last)) seen.push(next);
		last = next;
	});
	const { publish } = useActiveChatStore.getState();

	publish("s", chat());
	publish("s", chat({ queued: [queuedPrompt("q1")] }));
	publish("s", chat({ modes: [{ id: "plan", label: "Plan" }] }));
	publish("s", chat({ running: true }));
	publish("s", chat({ running: true, queued: [queuedPrompt("q2")] }));
	publish("s", chat({ running: false }));
	unsubscribe();

	expect(seen).toEqual([true, false]);
});

test("stop reaches the chat that is published for the session", () => {
	const stop = mock(() => {});
	useActiveChatStore.getState().publish("s", chat({ running: true, stop }));

	useActiveChatStore.getState().stop("other");
	useActiveChatStore.getState().stop("s");

	expect(stop).toHaveBeenCalledTimes(1);
});
