import { useDndContext } from "@dnd-kit/core";
import { useLayoutEffect, useRef } from "react";
import { useDashboardSidebarDnd } from "../../../../hooks/useSidebarDnd";
import { laneListShift } from "./laneListShift";

const FOLD_SETTLE_MS = 400;

function scrollParentOf(element: HTMLElement): HTMLElement | null {
	for (let node = element.parentElement; node; node = node.parentElement) {
		const { overflowY } = getComputedStyle(node);
		if (overflowY === "auto" || overflowY === "scroll") return node;
	}
	return null;
}

/**
 * The lanes fold at pickup, which moves the dragged lane's slot away from
 * its ghost. Shift the list so the slot stays under the ghost, and the lane
 * drops where the ghost is.
 */
export function useLaneDragAlignment() {
	const listRef = useRef<HTMLDivElement>(null);
	const { activeNode: lane } = useDndContext();
	const { activeType } = useDashboardSidebarDnd();
	const isLaneDrag = activeType === "lane";

	useLayoutEffect(() => {
		const list = listRef.current;
		if (!isLaneDrag || !lane || !list) return;
		const view = scrollParentOf(list);
		if (!view) return;
		const pickupTop = lane.getBoundingClientRect().top;

		let shift = 0;
		let frame = 0;
		const startedAt = performance.now();
		const align = () => {
			const listRect = list.getBoundingClientRect();
			const viewRect = view.getBoundingClientRect();
			const ownTravel = new DOMMatrixReadOnly(getComputedStyle(lane).transform)
				.m42;
			shift = laneListShift({
				pickupTop,
				slotTop: lane.getBoundingClientRect().top - ownTravel - shift,
				listTop: listRect.top - shift,
				listBottom: listRect.bottom - shift,
				viewTop: viewRect.top,
				viewBottom: viewRect.bottom,
			});
			list.style.transform = `translateY(${shift}px)`;
			if (performance.now() - startedAt < FOLD_SETTLE_MS) {
				frame = requestAnimationFrame(align);
			}
		};
		align();
		return () => {
			cancelAnimationFrame(frame);
			list.style.transform = "";
		};
	}, [isLaneDrag, lane]);

	return listRef;
}
