import { expect, test } from "bun:test";
import { waitingChat } from "./waitingChat";

const opening = {
	cloud: true,
	hostKnown: true,
	sessionsUnknown: true,
	activeIsChat: false,
	launching: false,
	tabKind: "chat" as const,
	storedSettled: true,
	chatClosed: false,
	ended: false,
};
const listedOpen = { ...opening, sessionsUnknown: false, activeIsChat: true };

test("a cloud chat opened before the list answers waits on its live view", () => {
	expect(waitingChat(opening).waiting).toBe(true);
});

test("prompts typed while it waits are held", () => {
	expect(waitingChat(opening).holdsPrompts).toBe(true);
});

test("a cached live row with the list unknown still holds prompts", () => {
	expect(waitingChat({ ...opening, activeIsChat: true }).holdsPrompts).toBe(
		true,
	);
});

test("prompts go out once the list says the chat is open", () => {
	expect(waitingChat(listedOpen).holdsPrompts).toBe(false);
});

test("a closed chat holds its prompts once listed", () => {
	expect(waitingChat({ ...listedOpen, chatClosed: true }).holdsPrompts).toBe(
		true,
	);
});

test("with no host yet, the stored copy shows instead of a live view", () => {
	expect(waitingChat({ ...opening, hostKnown: false }).waiting).toBe(false);
});

test("a computer's chat does not wait", () => {
	expect(waitingChat({ ...opening, cloud: false }).waiting).toBe(false);
});

test("a terminal does not wait", () => {
	expect(waitingChat({ ...opening, tabKind: "terminal" }).waiting).toBe(false);
});

test("a launch does not wait", () => {
	expect(waitingChat({ ...opening, launching: true }).waiting).toBe(false);
});

test("the live view waits for the stored copy to answer", () => {
	expect(waitingChat({ ...opening, storedSettled: false }).waiting).toBe(false);
});

test("an ended chat holds its prompts", () => {
	expect(waitingChat({ ...listedOpen, ended: true }).holdsPrompts).toBe(true);
});
