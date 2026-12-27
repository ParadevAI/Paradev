import { expect, test } from "bun:test";
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	customSystemSoundName,
	installSystemSound,
	soundDurationSeconds,
} from "./system-notification-sounds";

test("a re-imported custom ringtone gets a new system sound name", () => {
	const file = join(mkdtempSync(join(tmpdir(), "ringtone-")), "custom.mp3");
	writeFileSync(file, "first");
	const first = customSystemSoundName(file);
	writeFileSync(file, "second import");
	utimesSync(file, new Date(), new Date(Date.now() + 5_000));

	expect(first).toMatch(/^paradev-ringtone-[0-9a-f]{8}-.+\.mp3$/);
	expect(customSystemSoundName(file)).not.toBe(first);
});

test("an Ogg ringtone is installed as a WAV", () => {
	const file = join(mkdtempSync(join(tmpdir(), "ringtone-")), "custom.ogg");
	writeFileSync(file, "ogg");

	expect(customSystemSoundName(file)).toMatch(/\.wav$/);
});

test("an installed sound leaves no staging files behind", async () => {
	const source = join(mkdtempSync(join(tmpdir(), "ringtone-")), "custom.mp3");
	const soundsDir = mkdtempSync(join(tmpdir(), "sounds-"));
	writeFileSync(source, "audio");

	await installSystemSound(source, "installed.mp3", soundsDir);

	expect(readdirSync(soundsDir)).toEqual(["installed.mp3"]);
	expect(readFileSync(join(soundsDir, "installed.mp3"), "utf8")).toBe("audio");
});

test("a missing or absent custom ringtone has no system sound", () => {
	expect(customSystemSoundName("/missing/custom.mp3")).toBeNull();
	expect(customSystemSoundName(null)).toBeNull();
});

test.skipIf(process.platform !== "darwin")(
	"reads how long a sound is, and null for what is not audio",
	async () => {
		const ringtone = join(import.meta.dir, "../../resources/sounds/arcade.mp3");
		const notAudio = join(mkdtempSync(join(tmpdir(), "ringtone-")), "x.mp3");
		writeFileSync(notAudio, "not audio");

		expect(await soundDurationSeconds(ringtone)).toBeCloseTo(2, 0);
		expect(await soundDurationSeconds(notAudio)).toBeNull();
	},
);
