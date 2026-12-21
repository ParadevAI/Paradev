import { expect, test } from "bun:test";
import { parseNotificationAuthorization } from "./notification-permission";

test("reads the authorization from the helper's JSON line", () => {
	expect(
		parseNotificationAuthorization(
			'{"authorization":"authorized","sound":true}\n',
		),
	).toBe("authorized");
	expect(
		parseNotificationAuthorization('{"authorization":"notDetermined"}'),
	).toBe("notDetermined");
});

test("output that is not a known authorization is unknown", () => {
	expect(parseNotificationAuthorization("")).toBe("unknown");
	expect(parseNotificationAuthorization("crash log")).toBe("unknown");
	expect(parseNotificationAuthorization('{"authorization":"later"}')).toBe(
		"unknown",
	);
});
