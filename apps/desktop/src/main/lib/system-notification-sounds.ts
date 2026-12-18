import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { copyFile, mkdir, readdir, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { SUPERSET_HOME_DIR } from "./app-environment";
import { getCustomRingtonePath } from "./custom-ringtones";

// macOS plays a notification sound by name from the app bundle or from here.
const SYSTEM_SOUNDS_DIR = join(homedir(), "Library", "Sounds");
const SYSTEM_PLAYABLE_EXTENSIONS = new Set([".mp3", ".wav"]);
const INSTANCE_PREFIX = `paradev-ringtone-${createHash("sha256")
	.update(SUPERSET_HOME_DIR)
	.digest("hex")
	.slice(0, 8)}-`;

/** macOS caches a sound by its name, so each import gets a new one. */
export function customSystemSoundName(
	customRingtonePath: string | null,
): string | null {
	if (!customRingtonePath) return null;
	const extension = extname(customRingtonePath).toLowerCase();
	if (!SYSTEM_PLAYABLE_EXTENSIONS.has(extension)) return null;
	try {
		const { mtimeMs, size } = statSync(customRingtonePath);
		return `${INSTANCE_PREFIX}${Math.round(mtimeMs).toString(36)}-${size.toString(36)}${extension}`;
	} catch {
		return null;
	}
}

/** The custom ringtone's name for `Notification.sound`, once it is installed. */
export function getInstalledCustomSystemSound(): string | null {
	const name = customSystemSoundName(getCustomRingtonePath());
	return name && existsSync(join(SYSTEM_SOUNDS_DIR, name)) ? name : null;
}

/** Copies the custom ringtone where macOS can play it and removes old copies. */
export async function syncCustomSystemSound(): Promise<void> {
	if (process.platform !== "darwin") return;
	const sourcePath = getCustomRingtonePath();
	const name = customSystemSoundName(sourcePath);

	if (sourcePath && name) {
		await mkdir(SYSTEM_SOUNDS_DIR, { recursive: true });
		const target = join(SYSTEM_SOUNDS_DIR, name);
		if (!existsSync(target)) await copyFile(sourcePath, target);
	}

	if (!existsSync(SYSTEM_SOUNDS_DIR)) return;
	const stale = (await readdir(SYSTEM_SOUNDS_DIR)).filter(
		(file) => file.startsWith(INSTANCE_PREFIX) && file !== name,
	);
	await Promise.all(stale.map((file) => unlink(join(SYSTEM_SOUNDS_DIR, file))));
}
