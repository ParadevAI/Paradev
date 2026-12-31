import { useBoxPressureStore } from "./stores/boxPressureStore";

export function useBoxOutOfMemory(workspaceId: string): boolean {
	return useBoxPressureStore(
		(state) => state.workspaces[workspaceId]?.level === "critical",
	);
}
