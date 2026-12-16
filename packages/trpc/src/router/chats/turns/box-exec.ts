import { type BoxHost, createBoxHost } from "@superset/dev-runtime/boxHost";
import { type BoxAccess, boxIfUp, type TurnDeps } from "./engine";

/** exec/v1 in the Dev's box when the box is up, or null: it never starts one. */
export async function execIfUp(
	deps: TurnDeps,
	agentId: string,
): Promise<BoxHost | null> {
	let first: BoxAccess | null = await boxIfUp(deps, agentId);
	if (!first) return null;
	return createBoxHost({
		boxKey: agentId,
		ensureBox: async () => {
			const access = first ?? (await boxIfUp(deps, agentId));
			first = null;
			if (!access) throw new Error("the box stopped");
			return access;
		},
		fetch: deps.execFetch,
		now: () => (deps.now?.() ?? new Date()).getTime(),
	});
}
