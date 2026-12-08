import { useLayoutEffect, useState } from "react";

function px(value: string): number {
	return Number.parseFloat(value) || 0;
}

// Content width plus padding and border, so a stretched child still reports its own width.
function naturalWidth(element: Element): number {
	const range = document.createRange();
	range.selectNodeContents(element);
	const style = getComputedStyle(element);
	return (
		range.getBoundingClientRect().width +
		px(style.paddingLeft) +
		px(style.paddingRight) +
		px(style.borderLeftWidth) +
		px(style.borderRightWidth)
	);
}

export function useFitsOneRow(): [
	ref: (element: HTMLElement | null) => void,
	fits: boolean,
] {
	const [row, setRow] = useState<HTMLElement | null>(null);
	const [fits, setFits] = useState(true);
	useLayoutEffect(() => {
		const parent = row?.parentElement;
		if (!row || !parent) return;
		const measure = () => {
			const children = [...row.children];
			const gap = px(getComputedStyle(row).columnGap);
			const rowWidth =
				children.reduce((sum, child) => sum + naturalWidth(child), 0) +
				gap * Math.max(0, children.length - 1);
			const style = getComputedStyle(parent);
			const available =
				parent.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
			setFits(rowWidth <= available);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(row);
		observer.observe(parent);
		return () => observer.disconnect();
	}, [row]);
	return [setRow, fits];
}
