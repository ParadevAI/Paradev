import { type Flags, runtimeForFlag } from "../turns/loop-outside";

/** Whether new threads are made. A thread's turns run as functions, so an organization whose turns run in the box has none. */
export async function threadsOn(
	flags: Flags,
	organizationId: string,
): Promise<boolean> {
	return (await runtimeForFlag(flags, organizationId)) === "function";
}
