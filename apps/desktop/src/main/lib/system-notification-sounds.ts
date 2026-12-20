import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import {
	copyFile,
	mkdir,
	mkdtemp,
	readdir,
	rename,
	rm,
	unlink,
} from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { SUPERSET_HOME_DIR } from "./app-environment";
import { getCustomRingtonePath } from "./custom-ringtones";

// macOS plays a notification sound by name from the app bundle or from here.
const SYSTEM_SOUNDS_DIR = join(homedir(), "Library", "Sounds");
// macOS cannot play Ogg by name, so the installed copy is a WAV.
const INSTALLED_EXTENSION: Record<string, string> = {
	".mp3": ".mp3",
	".wav": ".wav",
	".ogg": ".wav",
};
const STAGING_PREFIX = ".paradev-ringtone-";
const execFileAsync = promisify(execFile);
const INSTANCE_PREFIX = `paradev-ringtone-${createHash("sha256")
	.update(SUPERSET_HOME_DIR)
	.digest("hex")
	.slice(0, 8)}-`;

/** macOS caches a sound by its name, so each import gets a new one. */
export function customSystemSoundName(
	customRingtonePath: string | null,
): string | null {
	if (!customRingtonePath) return null;
	const extension =
		INSTALLED_EXTENSION[extname(customRingtonePath).toLowerCase()];
	if (!extension) return null;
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

/** macOS must never see a partly written sound under its final name. */
export async function installSystemSound(
	sourcePath: string,
	name: string,
	soundsDir: string = SYSTEM_SOUNDS_DIR,
): Promise<void> {
	await mkdir(soundsDir, { recursive: true });
	const stagingDir = await mkdtemp(join(soundsDir, STAGING_PREFIX));
	try {
		const staged = join(stagingDir, name);
		if (extname(sourcePath).toLowerCase() === extname(name)) {
			await copyFile(sourcePath, staged);
		} else {
			await execFileAsync("/usr/bin/afconvert", [
				"-f",
				"WAVE",
				"-d",
				"LEI16",
				sourcePath,
				staged,
			]);
		}
		await rename(staged, join(soundsDir, name));
	} finally {
		await rm(stagingDir, { recursive: true, force: true });
	}
}

async function syncOnce(): Promise<void> {
	const sourcePath = getCustomRingtonePath();
	const name = customSystemSoundName(sourcePath);

	if (sourcePath && name && !existsSync(join(SYSTEM_SOUNDS_DIR, name))) {
		await installSystemSound(sourcePath, name);
	}

	if (!existsSync(SYSTEM_SOUNDS_DIR)) return;
	const stale = (await readdir(SYSTEM_SOUNDS_DIR)).filter(
		(file) => file.startsWith(INSTANCE_PREFIX) && file !== name,
	);
	await Promise.all(stale.map((file) => unlink(join(SYSTEM_SOUNDS_DIR, file))));
}

let pendingSync: Promise<void> = Promise.resolve();

/**
 * Installs the custom ringtone where macOS can play it and removes old copies.
 * Calls run one at a time, so a sync never removes what a later import installs.
 */
export function syncCustomSystemSound(): Promise<void> {
	if (process.platform !== "darwin") return Promise.resolve();
	pendingSync = pendingSync.catch(() => {}).then(syncOnce);
	return pendingSync;
}
