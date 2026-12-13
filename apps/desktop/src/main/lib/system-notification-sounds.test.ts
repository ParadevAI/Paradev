import { expect, test } from "bun:test";
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { customSystemSoundName } from "./system-notification-sounds";

test("a re-imported custom ringtone gets a new system sound name", () => {
	const file = join(mkdtempSync(join(tmpdir(), "ringtone-")), "custom.mp3");
	writeFileSync(file, "first");
	const first = customSystemSoundName(file);
	writeFileSync(file, "second import");
	utimesSync(file, new Date(), new Date(Date.now() + 5_000));

	expect(first).toMatch(/^paradev-ringtone-[0-9a-f]{8}-.+\.mp3$/);
	expect(customSystemSoundName(file)).not.toBe(first);
});

test("audio macOS cannot play, or no custom ringtone, has no system sound", () => {
	expect(customSystemSoundName("/missing/custom.ogg")).toBeNull();
	expect(customSystemSoundName("/missing/custom.mp3")).toBeNull();
	expect(customSystemSoundName(null)).toBeNull();
});
