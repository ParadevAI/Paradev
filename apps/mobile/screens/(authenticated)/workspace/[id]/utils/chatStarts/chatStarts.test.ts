import { expect, test } from "bun:test";
import { chatStart, forgetChatStart, startChat } from "./chatStarts";

const immediate = (callback: () => void, delayMs: number) => {
	if (delayMs < 15_000) queueMicrotask(callback);
	return () => {};
};

test("a launch has its pending start before the host answers", async () => {
	let answer = (_sessionId: string) => {};
	const started = startChat(
		"terminal-1",
		() =>
			new Promise<string>((resolve) => {
				answer = resolve;
			}),
	);
	expect(chatStart("terminal-1")).toBe(started);
	answer("session-1");
	expect(await started).toBe("session-1");
	forgetChatStart("terminal-1");
});

test("an asleep box is asked again until it answers", async () => {
	let calls = 0;
	const started = startChat(
		"terminal-2",
		async () => {
			calls += 1;
			if (calls < 3) throw new Error("410 Gone");
			return "session-2";
		},
		immediate,
	);
	expect(await started).toBe("session-2");
	expect(calls).toBe(3);
	forgetChatStart("terminal-2");
});
