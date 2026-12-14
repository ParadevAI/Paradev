import { expect, test } from "bun:test";
import { waitingChat } from "./waitingChat";

const opening = {
	cloud: true,
	hostKnown: true,
	sessionsUnknown: true,
	activeIsChat: false,
	launching: false,
	tabKind: "chat" as const,
	pending: false,
	sentFrom: false,
	chatClosed: false,
	ended: false,
};
const listedOpen = { ...opening, sessionsUnknown: false, activeIsChat: true };

test("a cloud chat opened before the list answers waits on its live view", () => {
	expect(waitingChat(opening).waiting).toBe(true);
});

test("prompts typed while the list is unknown go out, as on desktop", () => {
	expect(waitingChat(opening).holdsPrompts).toBe(false);
	expect(waitingChat({ ...opening, activeIsChat: true }).holdsPrompts).toBe(
		false,
	);
});

test("a chat the box has not listed opens live while prompts wait to go out", () => {
	const unlisted = { ...opening, sessionsUnknown: false, tabKind: null };
	expect(waitingChat(unlisted).waiting).toBe(false);
	expect(waitingChat({ ...unlisted, pending: true }).waiting).toBe(true);
	expect(
		waitingChat({ ...unlisted, pending: true, chatClosed: true }).waiting,
	).toBe(false);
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

test("an ended chat holds its prompts", () => {
	expect(waitingChat({ ...listedOpen, ended: true }).holdsPrompts).toBe(true);
});

test("an ended chat shows its stored copy and notice, not a live view", () => {
	expect(waitingChat({ ...opening, ended: true }).waiting).toBe(false);
});

test("a live view that mounted to send stays up once its prompts left the store", () => {
	const sent = {
		...opening,
		sessionsUnknown: false,
		tabKind: null,
		sentFrom: true,
	};
	expect(waitingChat(sent).waiting).toBe(true);
	expect(waitingChat({ ...sent, chatClosed: true }).waiting).toBe(false);
	expect(waitingChat({ ...sent, ended: true }).waiting).toBe(false);
});
