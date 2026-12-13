import type { DraggableSyntheticListeners } from "@dnd-kit/core";
import { createContext, useContext } from "react";

interface SidebarLaneDragHandle {
	listeners: DraggableSyntheticListeners;
	isBlocked: boolean;
	/** Moves the lane one place up (-1) or down (1). */
	move: (direction: -1 | 1) => void;
}

const SidebarLaneDragHandleContext =
	createContext<SidebarLaneDragHandle | null>(null);

export const SidebarLaneDragHandleProvider =
	SidebarLaneDragHandleContext.Provider;

export function useSidebarLaneDragHandle(): SidebarLaneDragHandle | null {
	return useContext(SidebarLaneDragHandleContext);
}
