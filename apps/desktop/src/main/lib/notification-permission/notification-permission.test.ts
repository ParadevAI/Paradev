import { expect, test } from "bun:test";
import {
	notificationSettingsUrl,
	toNotificationAuthorization,
} from "./notification-permission";

test("a value the native module does not define is unknown", () => {
	expect(toNotificationAuthorization("authorized")).toBe("authorized");
	expect(toNotificationAuthorization("notDetermined")).toBe("notDetermined");
	expect(toNotificationAuthorization("later")).toBe("unknown");
	expect(toNotificationAuthorization(undefined)).toBe("unknown");
});

test("the settings link opens the app's own page when its identifier is known", () => {
	expect(notificationSettingsUrl("com.example.app")).toEndWith(
		"Notifications-Settings.extension?id=com.example.app",
	);
	expect(notificationSettingsUrl("")).toEndWith(
		"Notifications-Settings.extension",
	);
});
