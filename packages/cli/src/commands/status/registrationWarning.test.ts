import { describe, expect, test } from "bun:test";
import type { HostHealth } from "../../lib/host/health";
import { registrationWarning } from "./registrationWarning";

function warn(health: HostHealth): string {
	return registrationWarning({
		health,
		cloudRegistered: health.cloudRegistered,
		organizationName: "Palette",
	});
}

describe("registrationWarning", () => {
	test("names Remote Access when it is off, not a retry", () => {
		const message = warn({
			healthy: true,
			cloudRegistered: false,
			relayEnabled: false,
		});
		expect(message).toContain("Remote Access is off");
		expect(message).toContain("Settings → Remote Access");
		expect(message).not.toContain("retries automatically");
	});

	test("reports a failed registration when Remote Access is on", () => {
		const message = warn({
			healthy: true,
			cloudRegistered: false,
			registrationError: "fetch failed",
			relayEnabled: true,
		});
		expect(message).toContain("not registered with the cloud for Palette");
		expect(message).toContain("(fetch failed)");
	});

	test("keeps the registration warning for a host-service without the field", () => {
		expect(warn({ healthy: true, cloudRegistered: false })).toContain(
			"not registered with the cloud",
		);
	});

	test("says nothing for a registered or unresponsive host", () => {
		expect(
			warn({ healthy: true, cloudRegistered: true, relayEnabled: true }),
		).toBe("");
		expect(warn({ healthy: false })).toBe("");
	});
});
