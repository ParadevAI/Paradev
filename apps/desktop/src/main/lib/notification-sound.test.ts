import { expect, test } from "bun:test";
import { systemSoundFor } from "./notification-sound";

test("the system plays the selected ringtone by its file name", () => {
	expect(systemSoundFor({ muted: false, ringtoneId: "ping" }, null)).toBe(
		"ping.mp3",
	);
	expect(systemSoundFor({ muted: false, ringtoneId: "gone" }, null)).toBe(
		"arcade.mp3",
	);
});

test("a muted or legacy 'none' ringtone leaves the notification silent", () => {
	expect(systemSoundFor({ muted: true, ringtoneId: "ping" }, null)).toBeNull();
	expect(systemSoundFor({ muted: false, ringtoneId: null }, null)).toBeNull();
});

test("a custom ringtone plays once installed, the default one until then", () => {
	const custom = { muted: false, ringtoneId: "custom" };
	expect(systemSoundFor(custom, "paradev-ringtone-a.mp3")).toBe(
		"paradev-ringtone-a.mp3",
	);
	expect(systemSoundFor(custom, null)).toBe("arcade.mp3");
});
