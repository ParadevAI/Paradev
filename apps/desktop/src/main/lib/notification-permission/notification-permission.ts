import { existsSync } from "node:fs";
import path from "node:path";
import { app } from "electron";

const MODULE_NAME = "paradev-notification-settings.node";
const CACHE_MS = 5_000;
const NOTIFICATION_SETTINGS_URL =
	"x-apple.systempreferences:com.apple.Notifications-Settings.extension";

const AUTHORIZATIONS = ["authorized", "denied", "notDetermined"] as const;

export type NotificationAuthorization =
	| (typeof AUTHORIZATIONS)[number]
	/** Not macOS, or the native module is missing or failed. */
	| "unknown";

interface NotificationSettingsModule {
	getAuthorization(): string;
	getBundleIdentifier(): string;
}

export function toNotificationAuthorization(
	value: unknown,
): NotificationAuthorization {
	return AUTHORIZATIONS.find((known) => known === value) ?? "unknown";
}

/** macOS only shows its permission prompt once; after that the user changes it here. */
export function notificationSettingsUrl(bundleIdentifier: string): string {
	return bundleIdentifier
		? `${NOTIFICATION_SETTINGS_URL}?id=${bundleIdentifier}`
		: NOTIFICATION_SETTINGS_URL;
}

let loaded: NotificationSettingsModule | null | undefined;

function loadModule(): NotificationSettingsModule | null {
	if (loaded !== undefined) return loaded;
	loaded = null;
	if (process.platform !== "darwin") return loaded;
	const modulePath = app.isPackaged
		? path.join(process.resourcesPath, "resources/bin", MODULE_NAME)
		: path.join(app.getAppPath(), "dist/resources/bin", MODULE_NAME);
	if (!existsSync(modulePath)) return loaded;
	try {
		const nativeModule = { exports: {} as NotificationSettingsModule };
		process.dlopen(nativeModule, modulePath);
		loaded = nativeModule.exports;
	} catch (error) {
		console.warn("[notification-permission] Failed to load", error);
	}
	return loaded;
}

let cached: { at: number; value: NotificationAuthorization } | null = null;

/** Whether macOS shows, and plays the sound of, the app's notifications. */
export function getNotificationAuthorization(): NotificationAuthorization {
	if (!cached || Date.now() - cached.at > CACHE_MS) {
		let value: NotificationAuthorization = "unknown";
		try {
			value = toNotificationAuthorization(loadModule()?.getAuthorization());
		} catch (error) {
			console.warn("[notification-permission] Failed to read", error);
		}
		cached = { at: Date.now(), value };
	}
	return cached.value;
}

export async function openNotificationSettings(
	openExternal: (url: string) => Promise<void>,
): Promise<void> {
	cached = null;
	await openExternal(
		notificationSettingsUrl(loadModule()?.getBundleIdentifier() ?? ""),
	);
}
