import { useLayoutEffect, useState } from "react";
import { CENTERED_CONTENT_WIDTH_PX } from "../../../../constants";
import { INSET_PX } from "../../constants";

/** Whether `host` can show the panel beside its content. */
export function useHasPanelRoom(host: HTMLElement | null): boolean {
	const [hasRoom, setHasRoom] = useState(false);

	useLayoutEffect(() => {
		if (!host) return;
		const measure = () =>
			setHasRoom(host.clientWidth >= CENTERED_CONTENT_WIDTH_PX + 2 * INSET_PX);
		// The observer first reports after the pane is laid out at full width. A
		// terminal in the pane would send its program that width, then this one.
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(host);
		return () => observer.disconnect();
	}, [host]);

	return hasRoom;
}
