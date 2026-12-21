import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const BINARY_NAME = "paradev-notification-settings";
const READ_TIMEOUT_MS = 3_000;
// The system prompt stays until the user answers it.
const REQUEST_TIMEOUT_MS = 120_000;
const CACHE_MS = 5_000;
const NOTIFICATION_SETTINGS_URL =
	"x-apple.systempreferences:com.apple.Notifications-Settings.extension";

export type NotificationAuthorization =
	| "authorized"
	| "denied"
	| "notDetermined"
	/** Not macOS, or the helper is missing or failed. */
	| "unknown";

export function parseNotificationAuthorization(
	stdout: string,
): NotificationAuthorization {
	try {
		const { authorization } = JSON.parse(
			stdout.trim().split("\n").at(-1) ?? "",
		);
		return authorization === "authorized" ||
			authorization === "denied" ||
			authorization === "notDetermined"
			? authorization
			: "unknown";
	} catch {
		return "unknown";
	}
}

/** The helper reads the settings of the app bundle that holds it. */
function helperPath(): string | null {
	if (process.platform !== "darwin") return null;
	const candidate = path.join(path.dirname(process.execPath), BINARY_NAME);
	return existsSync(candidate) ? candidate : null;
}

function runHelper(
	args: string[],
	timeout: number,
): Promise<NotificationAuthorization> {
	const binary = helperPath();
	if (!binary) return Promise.resolve("unknown");
	return new Promise((resolve) => {
		execFile(binary, args, { timeout }, (error, stdout) => {
			resolve(error ? "unknown" : parseNotificationAuthorization(stdout));
		});
	});
}

let cached: { at: number; value: Promise<NotificationAuthorization> } | null =
	null;

/** Whether macOS shows, and plays the sound of, the app's notifications. */
export function getNotificationAuthorization(): Promise<NotificationAuthorization> {
	if (!cached || Date.now() - cached.at > CACHE_MS) {
		cached = { at: Date.now(), value: runHelper([], READ_TIMEOUT_MS) };
	}
	return cached.value;
}

/**
 * Shows the system prompt while the user has not answered it. After that only
 * System Settings can change the answer, so this opens it.
 */
export async function requestNotificationAuthorization(
	openExternal: (url: string) => Promise<void>,
): Promise<NotificationAuthorization> {
	const current = await runHelper([], READ_TIMEOUT_MS);
	cached = null;
	if (current === "notDetermined") {
		return runHelper(["request"], REQUEST_TIMEOUT_MS);
	}
	await openExternal(NOTIFICATION_SETTINGS_URL);
	return current;
}
