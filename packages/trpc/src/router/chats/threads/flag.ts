import { organizationFlagEnabled } from "../../../lib/feature-flags";
import { type Flags, runtimeForFlag } from "../turns/loop-outside";

export const SESSIONS_FLAG = "devs-sessions";

/** Whether new sessions are made. A session's turns run as functions, so an organization whose turns run in the box has none. */
export async function sessionsOn(
	flags: Flags,
	organizationId: string,
): Promise<boolean> {
	const [on, runtime] = await Promise.all([
		organizationFlagEnabled(flags, SESSIONS_FLAG, organizationId),
		runtimeForFlag(flags, organizationId),
	]);
	return on && runtime === "function";
}
