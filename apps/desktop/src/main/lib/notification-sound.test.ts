import { expect, test } from "bun:test";
import { systemSoundFor } from "./notification-sound";

const ping = { muted: false, ringtoneId: "ping" };

test("the system plays the selected ringtone by its file name", () => {
	expect(systemSoundFor(ping, null, "authorized")).toBe("ping.mp3");
	expect(
		systemSoundFor({ muted: false, ringtoneId: "gone" }, null, "authorized"),
	).toBe("arcade.mp3");
});

test("a muted or legacy 'none' ringtone leaves the notification silent", () => {
	expect(
		systemSoundFor({ muted: true, ringtoneId: "ping" }, null, "authorized"),
	).toBeNull();
	expect(
		systemSoundFor({ muted: false, ringtoneId: null }, null, "authorized"),
	).toBeNull();
});

test("a custom ringtone that is not installed falls back to the default", () => {
	const custom = { muted: false, ringtoneId: "custom" };
	expect(systemSoundFor(custom, "paradev-ringtone-a.mp3", "authorized")).toBe(
		"paradev-ringtone-a.mp3",
	);
	expect(systemSoundFor(custom, null, "authorized")).toBe("arcade.mp3");
});

test("the app keeps the ringtone while macOS does not allow notifications", () => {
	expect(systemSoundFor(ping, null, "denied")).toBeNull();
	expect(systemSoundFor(ping, null, "notDetermined")).toBeNull();
	expect(systemSoundFor(ping, null, "unknown")).toBeNull();
});
