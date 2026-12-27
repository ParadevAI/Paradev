import type { DraggableSyntheticListeners } from "@dnd-kit/core";
import { createContext, useContext } from "react";

interface SidebarLaneDragHandle {
	listeners: DraggableSyntheticListeners;
	isBlocked: boolean;
}

const SidebarLaneDragHandleContext =
	createContext<SidebarLaneDragHandle | null>(null);

export const SidebarLaneDragHandleProvider =
	SidebarLaneDragHandleContext.Provider;

export function useSidebarLaneDragHandle(): SidebarLaneDragHandle | null {
	return useContext(SidebarLaneDragHandleContext);
}
