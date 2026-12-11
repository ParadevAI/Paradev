import { expect, test } from "bun:test";
import { waitingChat } from "./waitingChat";

const opening = {
	cloud: true,
	hostKnown: true,
	sessionsUnknown: true,
	activeIsChat: false,
	launching: false,
	tabKind: "chat" as const,
	chatClosed: false,
};

test("a cloud chat opened before the list answers waits on its live view", () => {
	expect(waitingChat(opening).waiting).toBe(true);
});

test("prompts typed while it waits are held until the list says the chat is open", () => {
	expect(waitingChat(opening).holdsPrompts).toBe(true);
	expect(
		waitingChat({ ...opening, sessionsUnknown: false, activeIsChat: true })
			.holdsPrompts,
	).toBe(false);
});

test("a closed chat holds its prompts once listed", () => {
	expect(
		waitingChat({
			...opening,
			sessionsUnknown: false,
			activeIsChat: true,
			chatClosed: true,
		}).holdsPrompts,
	).toBe(true);
});

test("with no host yet, the stored copy shows instead of a live view", () => {
	expect(waitingChat({ ...opening, hostKnown: false }).waiting).toBe(false);
});

test("a computer's chat, a terminal, or a launch does not wait", () => {
	expect(waitingChat({ ...opening, cloud: false }).waiting).toBe(false);
	expect(waitingChat({ ...opening, tabKind: "terminal" }).waiting).toBe(false);
	expect(waitingChat({ ...opening, launching: true }).waiting).toBe(false);
});
