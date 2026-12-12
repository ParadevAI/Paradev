import { expect, test } from "bun:test";
import { queuesMessage, screenMode, showsLaunchView } from "./screenMode";

const none = {
	failedCreate: false,
	launching: false,
	freshChat: false,
	blankChat: false,
	held: false,
};

test("a fresh chat wins over the blank chat", () => {
	expect(screenMode({ ...none, freshChat: true, blankChat: true })).toBe(
		"fresh",
	);
});

test("a fresh chat shows its launch view", () => {
	expect(showsLaunchView("fresh")).toBe(true);
});

test("a message sent to a fresh chat is queued", () => {
	expect(queuesMessage("fresh")).toBe(true);
});

test("a blank chat shows its launch view", () => {
	expect(showsLaunchView("blank")).toBe(true);
});

test("a message sent to a blank chat is sent at once", () => {
	expect(queuesMessage("blank")).toBe(false);
});

test("a failed create wins over a fresh chat", () => {
	expect(screenMode({ ...none, failedCreate: true, freshChat: true })).toBe(
		"failed-create",
	);
});

test("held sends make the mode held", () => {
	expect(screenMode({ ...none, held: true })).toBe("held");
});

test("a message sent while held is queued", () => {
	expect(queuesMessage("held")).toBe(true);
});

test("a live chat has no launch view", () => {
	expect(showsLaunchView(screenMode(none))).toBe(false);
});

test("a message sent to a live chat is sent at once", () => {
	expect(queuesMessage(screenMode(none))).toBe(false);
});
