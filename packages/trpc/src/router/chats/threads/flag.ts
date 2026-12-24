import { organizationFlagEnabled } from "../../../lib/feature-flags";
import { type Flags, runtimeForFlag } from "../turns/loop-outside";

export const THREADS_FLAG = "devs-threads";

/** Whether new threads are made. A thread's turns run as functions, so an organization whose turns run in the box has none. */
export async function threadsOn(
	flags: Flags,
	organizationId: string,
): Promise<boolean> {
	const [on, runtime] = await Promise.all([
		organizationFlagEnabled(flags, THREADS_FLAG, organizationId),
		runtimeForFlag(flags, organizationId),
	]);
	return on && runtime === "function";
}
