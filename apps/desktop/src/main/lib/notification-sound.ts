import { settings } from "@superset/local-db";
import {
	CUSTOM_RINGTONE_ID,
	DEFAULT_RINGTONE_ID,
	getRingtoneFilename,
} from "../../shared/ringtones";
import { getCustomRingtonePath } from "./custom-ringtones";
import { isLinuxDoNotDisturbOn } from "./linux-do-not-disturb";
import { localDb } from "./local-db";
import {
	getNotificationAuthorization,
	type NotificationAuthorization,
} from "./notification-permission";
import { playSoundFile } from "./play-sound";
import { getSoundPath } from "./sound-paths";
import { getInstalledCustomSystemSound } from "./system-notification-sounds";

interface SoundSettings {
	muted: boolean;
	/** 0..100 */
	volume: number;
	/** `null` is the legacy "none" choice from before the muted toggle. */
	ringtoneId: string | null;
}

function readSoundSettings(): SoundSettings {
	try {
		const row = localDb.select().from(settings).get();
		const rawVolume = row?.notificationVolume;
		const ringtoneId = row?.selectedRingtoneId ?? DEFAULT_RINGTONE_ID;
		return {
			muted: row?.notificationSoundsMuted ?? false,
			volume:
				typeof rawVolume === "number" && Number.isFinite(rawVolume)
					? Math.max(0, Math.min(100, rawVolume))
					: 100,
			ringtoneId: ringtoneId === "none" ? null : ringtoneId,
		};
	} catch (error) {
		console.warn("[notification-sound] Failed to read sound settings", error);
		return { muted: false, volume: 100, ringtoneId: DEFAULT_RINGTONE_ID };
	}
}

/** A stale or unknown id falls back to the default ringtone. */
function builtInRingtoneFilename(ringtoneId: string): string {
	return (
		getRingtoneFilename(ringtoneId) || getRingtoneFilename(DEFAULT_RINGTONE_ID)
	);
}

/**
 * The `sound` a macOS notification carries so that the system plays the
 * ringtone: Focus, the app's notification settings and the alert volume then
 * apply to it. `null` when the notification must stay silent: sounds are
 * muted, or the app plays the ringtone itself (other platforms, and macOS
 * while it does not allow the app's notifications and so plays no sound).
 */
export async function getSystemNotificationSound(): Promise<string | null> {
	if (process.platform !== "darwin") return null;
	return systemSoundFor(
		readSoundSettings(),
		getInstalledCustomSystemSound(),
		await getNotificationAuthorization(),
	);
}

export function systemSoundFor(
	{ muted, ringtoneId }: Pick<SoundSettings, "muted" | "ringtoneId">,
	installedCustomSound: string | null,
	authorization: NotificationAuthorization,
): string | null {
	if (muted || ringtoneId === null || authorization !== "authorized") {
		return null;
	}
	if (ringtoneId === CUSTOM_RINGTONE_ID && installedCustomSound) {
		return installedCustomSound;
	}
	return builtInRingtoneFilename(ringtoneId);
}

/** False when sounds are muted or the desktop's Do Not Disturb is on. */
export async function appMayChime(): Promise<boolean> {
	if (readSoundSettings().muted) return false;
	return process.platform !== "linux" || !(await isLinuxDoNotDisturbOn());
}

/**
 * Plays the selected ringtone with the platform's audio player: where the
 * system does not play it, and on macOS when the notification failed to show.
 */
export function playNotificationSound(): void {
	const { muted, volume, ringtoneId } = readSoundSettings();
	if (muted || ringtoneId === null) return;

	const soundPath =
		(ringtoneId === CUSTOM_RINGTONE_ID ? getCustomRingtonePath() : null) ??
		getSoundPath(builtInRingtoneFilename(ringtoneId));
	playSoundFile(soundPath, volume);
}
