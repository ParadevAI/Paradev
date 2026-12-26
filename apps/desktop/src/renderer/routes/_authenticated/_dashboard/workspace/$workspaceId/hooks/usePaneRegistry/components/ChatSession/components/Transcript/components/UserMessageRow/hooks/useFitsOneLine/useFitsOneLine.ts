import { type RefCallback, useCallback, useState } from "react";

export function useFitsOneLine(): [
	ref: RefCallback<HTMLElement>,
	fits: boolean,
] {
	const [fits, setFits] = useState(true);
	const ref = useCallback((element: HTMLElement | null) => {
		if (!element) return;
		const measure = () => {
			const lineHeight = Number.parseFloat(
				getComputedStyle(element).lineHeight,
			);
			setFits(!(lineHeight > 0) || element.clientHeight <= lineHeight * 1.5);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	return [ref, fits];
}
