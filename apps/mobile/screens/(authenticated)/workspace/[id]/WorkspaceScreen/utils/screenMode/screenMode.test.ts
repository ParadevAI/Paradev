import { expect, test } from "bun:test";
import { queuesMessage, screenMode, showsLaunchView } from "./screenMode";

const none = {
	failedCreate: false,
	launching: false,
	freshChat: false,
	blankChat: false,
	storedChat: false,
	chatClosed: false,
};

test("a fresh chat wins over the blank chat, so a message goes to the chat the user picked", () => {
	const mode = screenMode({ ...none, freshChat: true, blankChat: true });
	expect(mode).toBe("fresh");
	expect(showsLaunchView(mode)).toBe(true);
	expect(queuesMessage(mode)).toBe(true);

	const blank = screenMode({ ...none, blankChat: true });
	expect(showsLaunchView(blank)).toBe(true);
	expect(queuesMessage(blank)).toBe(false);

	expect(screenMode({ ...none, failedCreate: true, freshChat: true })).toBe(
		"failed-create",
	);
	expect(queuesMessage(screenMode({ ...none, storedChat: true }))).toBe(true);
	const live = screenMode(none);
	expect(showsLaunchView(live) || queuesMessage(live)).toBe(false);
});
