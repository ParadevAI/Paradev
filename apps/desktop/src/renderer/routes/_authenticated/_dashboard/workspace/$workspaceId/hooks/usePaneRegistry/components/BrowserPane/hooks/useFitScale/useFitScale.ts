import { type RefObject, useLayoutEffect, useState } from "react";
import { fitScale } from "../../utils/fitScale";

/** Tracks the scale at which a device of `width` x `height` fits `containerRef`. */
export function useFitScale(
	containerRef: RefObject<HTMLElement | null>,
	width: number,
	height: number,
	enabled: boolean,
): number {
	const [scale, setScale] = useState(1);

	useLayoutEffect(() => {
		const container = containerRef.current;
		if (!enabled || !container) {
			setScale(1);
			return;
		}
		const measure = () => {
			const box = container.getBoundingClientRect();
			setScale(fitScale({ width, height }, box));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(container);
		return () => observer.disconnect();
	}, [containerRef, width, height, enabled]);

	return scale;
}
