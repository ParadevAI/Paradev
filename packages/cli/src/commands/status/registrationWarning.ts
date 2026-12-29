import type { HostHealth } from "../../lib/host/health";
import { REMOTE_ACCESS_HINT } from "../../lib/host/remote-access";

export function registrationWarning(args: {
	health: HostHealth;
	cloudRegistered: boolean | undefined;
	organizationName: string;
}): string {
	const { health, cloudRegistered, organizationName } = args;
	if (!health.healthy) return "";
	if (health.relayEnabled === false) {
		return `\nRemote Access is off — other devices and automations can't reach this machine\nHint: ${REMOTE_ACCESS_HINT}`;
	}
	if (cloudRegistered !== false) return "";
	const reason = health.registrationError
		? ` (${health.registrationError})`
		: "";
	return `\nWarning: not registered with the cloud for ${organizationName}${reason} — hosts list and automations won't see this machine\nHint: check host-service.log; registration retries automatically, or run: paradev stop && paradev start`;
}
