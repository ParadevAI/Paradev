import {
	type BoxClient,
	type BoxClientOptions,
	createBoxClient,
} from "@superset/dev-runtime/boxClient";
import type { TurnDeps } from "./engine";

/**
 * The box client on the Dev's box. `open` runs before the first call (it may
 * start the box); a job's watcher reports to the API's routes for boxes.
 */
export function devBoxClient(
	deps: Pick<TurnDeps, "boxes" | "boxApiUrl">,
	agentId: string,
	open: () => Promise<unknown>,
	opts: Pick<BoxClientOptions, "env" | "commandEnv" | "prepare"> = {},
): BoxClient {
	return createBoxClient({
		box: async () => {
			await open();
			return deps.boxes.commands(agentId);
		},
		...(deps.boxApiUrl ? { apiUrl: deps.boxApiUrl } : {}),
		...opts,
	});
}

/** The box client on the Dev's box when it is up, or null: it never starts one. */
export async function boxClientIfUp(
	deps: Pick<TurnDeps, "boxes" | "boxApiUrl">,
	agentId: string,
): Promise<BoxClient | null> {
	if (!(await deps.boxes.status(agentId))) return null;
	return devBoxClient(deps, agentId, async () => {});
}
