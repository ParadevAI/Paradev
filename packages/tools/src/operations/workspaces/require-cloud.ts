import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";

export const HOST_HINT =
	"Pass the host it lives on: hostId (see hosts_list), or --local / --host <id> in the CLI";

/**
 * Omitting the host means a cloud workspace only for an account that can use
 * them; for everyone else the host stays required.
 */
export async function requireCloudUnlessHost(
	ctx: ToolContext,
	hostId: string | undefined,
): Promise<void> {
	if (hostId) return;
	const { available } = await ctx.api.cloudWorkspace.available.query();
	if (!available) {
		throw new ToolError("This account has no cloud workspaces", HOST_HINT);
	}
}
