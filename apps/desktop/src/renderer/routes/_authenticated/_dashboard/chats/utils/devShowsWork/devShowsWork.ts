import type { ChatState } from "@superset/chats-core";

/** Whether the person sees what a Dev does (its thinking and tool calls): the Dev's owner, with the debug view on. */
export function devShowsWork(
	state: Pick<ChatState, "meId" | "devs"> | null,
	debugView: boolean,
	devId: string,
): boolean {
	return (
		debugView && !!state?.meId && state.devs[devId]?.ownerId === state.meId
	);
}
