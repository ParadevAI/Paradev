import { useBoxPressureStore } from "./stores/boxPressureStore";

/** False while the box resizes and until it reports again at its new size. */
export function useBoxOutOfMemory(workspaceId: string): boolean {
	return useBoxPressureStore(
		(state) =>
			state.workspaces[workspaceId]?.level === "critical" &&
			!state.resizing[workspaceId] &&
			!state.outdated[workspaceId],
	);
}
