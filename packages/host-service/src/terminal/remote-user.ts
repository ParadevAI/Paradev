import { currentLaunchSource } from "../agent-launch-analytics/agent-launch-analytics.ts";

/**
 * A person on another machine, through the relay. Automations also arrive
 * through the relay, but nobody watches their terminals from another screen.
 */
export function isRemoteUser(isLocalCaller: boolean | undefined): boolean {
	return isLocalCaller === false && currentLaunchSource() !== "automation";
}
