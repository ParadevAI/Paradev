export const PANE_MIN_SIZE_CLASS_NAME = "min-h-[160px] min-w-[260px]";

// react-resizable-panels owns the pointer lifecycle for resize handles. A
// collapsed handle can move underneath the pointer before pointerup, so the
// double-click gesture is recognized from pointer-down capture on the handle.
export const RESIZE_HANDLE_DOUBLE_CLICK_DELAY_MS = 500;

// Native double-click recognition tolerates a small amount of pointer jitter.
// Movement beyond this threshold means the gesture was a resize, not a click.
export const RESIZE_HANDLE_CLICK_MAX_MOVEMENT_PX = 4;

// At a T-junction, a nested perpendicular handle can overlap its ancestor's
// hit area. Shallower handles stay above deeper ones so the border under the
// pointer does not change identity after that border is dragged. The pane
// tree root isolates, so these values only order elements within the tree —
// they never lift a handle above portalled overlays like dialogs.
export const RESIZE_HANDLE_BASE_Z_INDEX = 100;

export const FLAT_HANDLE_CLASS =
	"before:pointer-events-none before:absolute before:inset-y-0 before:left-1/2 before:w-[3px] before:-translate-x-1/2 before:bg-foreground/30 before:opacity-0 before:transition-opacity before:duration-150 data-[resize-handle-state=hover]:before:opacity-100 data-[resize-handle-state=drag]:before:opacity-100 motion-reduce:before:transition-none data-[panel-group-direction=vertical]:before:inset-x-0 data-[panel-group-direction=vertical]:before:top-1/2 data-[panel-group-direction=vertical]:before:bottom-auto data-[panel-group-direction=vertical]:before:left-0 data-[panel-group-direction=vertical]:before:h-[3px] data-[panel-group-direction=vertical]:before:w-full data-[panel-group-direction=vertical]:before:translate-x-0 data-[panel-group-direction=vertical]:before:-translate-y-1/2";
