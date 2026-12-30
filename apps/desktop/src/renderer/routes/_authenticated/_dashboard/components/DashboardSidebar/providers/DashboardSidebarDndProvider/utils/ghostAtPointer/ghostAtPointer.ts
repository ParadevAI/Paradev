import type { Modifier } from "@dnd-kit/core";

interface GhostOffsetInput {
	pointerY: number;
	ghostTop: number;
	ghostHeight: number;
}

/** The distance that centres a ghost on the pointer that picked it up. */
export function ghostOffsetToPointer({
	pointerY,
	ghostTop,
	ghostHeight,
}: GhostOffsetInput): number {
	return pointerY - ghostTop - ghostHeight / 2;
}

/** A lane is picked up by its header, which can sit below the top of the lane. */
export const ghostAtPointer: Modifier = ({
	activatorEvent,
	draggingNodeRect,
	transform,
}) => {
	if (!draggingNodeRect || !(activatorEvent instanceof MouseEvent)) {
		return transform;
	}
	return {
		...transform,
		y:
			transform.y +
			ghostOffsetToPointer({
				pointerY: activatorEvent.clientY,
				ghostTop: draggingNodeRect.top,
				ghostHeight: draggingNodeRect.height,
			}),
	};
};
