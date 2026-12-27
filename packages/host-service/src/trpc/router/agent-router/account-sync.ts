import { alsoWaitBeforeAgentLaunch } from "../../../runtime/agent-integrations-ready";
import { listAndSyncRouterAccounts } from "./agent-router";
import type { RouterCaller } from "./client";

const SYNC_INTERVAL_MS = 5 * 60_000;
const LAUNCH_WAIT_MS = 5_000;

/**
 * Keeps the launch state in step with accounts changed on another machine.
 * A sandbox has no login of its own, so its first agent waits for the first read.
 */
export function startRouterAccountSync(
	target: RouterCaller,
	{ holdLaunches = false }: { holdLaunches?: boolean } = {},
): void {
	const sync = () =>
		listAndSyncRouterAccounts(target).then(
			() => undefined,
			(error) =>
				console.warn(
					"[host-service] could not read agent accounts from the router:",
					error instanceof Error ? error.message : error,
				),
		);
	const first = sync();
	if (holdLaunches) {
		alsoWaitBeforeAgentLaunch(
			Promise.race([
				first,
				new Promise((resolve) => setTimeout(resolve, LAUNCH_WAIT_MS).unref()),
			]),
		);
	}
	setInterval(() => void sync(), SYNC_INTERVAL_MS).unref();
}
