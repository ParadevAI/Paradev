import { useEffect, useState } from "react";
import { WINDOW_IDS, type WindowId } from "../../../../windows";

const LINE_AT_35_PERCENT = "-35% 0px -64% 0px";

export function useActiveWindow(): WindowId {
	const [active, setActive] = useState<WindowId>(WINDOW_IDS[0]);

	useEffect(() => {
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) setActive(entry.target.id as WindowId);
				}
			},
			{ rootMargin: LINE_AT_35_PERCENT },
		);
		for (const id of WINDOW_IDS) {
			const element = document.getElementById(id);
			if (element) observer.observe(element);
		}
		return () => observer.disconnect();
	}, []);

	return active;
}
