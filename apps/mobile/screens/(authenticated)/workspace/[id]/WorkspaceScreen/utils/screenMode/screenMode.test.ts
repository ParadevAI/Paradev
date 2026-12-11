import { expect, test } from "bun:test";
import { waitingChat } from "../waitingChat";
import { queuesMessage, screenMode, showsLaunchView } from "./screenMode";

const none = {
	failedCreate: false,
	launching: false,
	freshChat: false,
	blankChat: false,
	held: false,
};

test("a fresh chat wins over the blank chat, so a message goes to the chat the user picked", () => {
	const mode = screenMode({ ...none, freshChat: true, blankChat: true });
	expect(mode).toBe("fresh");
	expect(showsLaunchView(mode)).toBe(true);
	expect(queuesMessage(mode)).toBe(true);
});

test("a blank chat shows its launch view and sends at once", () => {
	const blank = screenMode({ ...none, blankChat: true });
	expect(showsLaunchView(blank)).toBe(true);
	expect(queuesMessage(blank)).toBe(false);
});

test("a failed create wins over a fresh chat", () => {
	expect(screenMode({ ...none, failedCreate: true, freshChat: true })).toBe(
		"failed-create",
	);
});

test("a live chat sends at once", () => {
	const live = screenMode(none);
	expect(showsLaunchView(live) || queuesMessage(live)).toBe(false);
});

test("a message sent to a cached live chat while the box's list is unknown is queued", () => {
	const { holdsPrompts } = waitingChat({
		cloud: true,
		hostKnown: true,
		sessionsUnknown: true,
		activeIsChat: true,
		launching: false,
		tabKind: "chat",
		chatClosed: false,
	});
	expect(queuesMessage(screenMode({ ...none, held: holdsPrompts }))).toBe(true);
});
