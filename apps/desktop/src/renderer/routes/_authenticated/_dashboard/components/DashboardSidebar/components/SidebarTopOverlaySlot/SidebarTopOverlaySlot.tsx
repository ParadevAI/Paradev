import { useSidebarTopOverlay } from "../../providers/SidebarTopOverlayProvider";

/** Sits under the shell header; what is portaled into it covers the Search row. */
export function SidebarTopOverlaySlot() {
	const overlay = useSidebarTopOverlay();
	return <div ref={overlay?.setSlot} className="relative z-20 h-0" />;
}
