import { useSidebarTopOverlay } from "../../providers/SidebarTopOverlayProvider";

/** Sits between the header and the list; overlays in it cover the Search row. */
export function SidebarTopOverlaySlot() {
	const overlay = useSidebarTopOverlay();
	return <div ref={overlay?.setSlot} className="relative z-20 h-0" />;
}
