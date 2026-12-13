import { createContext, type ReactNode, useContext, useState } from "react";

interface SidebarTopOverlayContextValue {
	slot: HTMLElement | null;
	setSlot: (slot: HTMLElement | null) => void;
}

const SidebarTopOverlayContext =
	createContext<SidebarTopOverlayContextValue | null>(null);

export function SidebarTopOverlayProvider({
	children,
}: {
	children: ReactNode;
}) {
	const [slot, setSlot] = useState<HTMLElement | null>(null);
	return (
		<SidebarTopOverlayContext.Provider value={{ slot, setSlot }}>
			{children}
		</SidebarTopOverlayContext.Provider>
	);
}

export function useSidebarTopOverlay(): SidebarTopOverlayContextValue | null {
	return useContext(SidebarTopOverlayContext);
}
