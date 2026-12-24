import type { BrowserWindow } from "electron";
import { FRAME_PRESS_CHANNEL, type FramePress } from "shared/frame-press";

// The mouse position is relative to the subframe. Hit testing in the renderer
// needs the screen position relative to the window, in CSS pixels.
export function framePressPoint(
	{ globalX, globalY }: Pick<Electron.MouseInputEvent, "globalX" | "globalY">,
	bounds: Pick<Electron.Rectangle, "x" | "y">,
	zoom: number,
): FramePress | null {
	if (globalX === undefined || globalY === undefined) return null;
	return { x: (globalX - bounds.x) / zoom, y: (globalY - bounds.y) / zoom };
}

export function forwardFramePresses(window: BrowserWindow) {
	const contents = window.webContents;
	contents.on("before-mouse-event", (_, mouse) => {
		if (mouse.type !== "mouseDown" || !contents.mainFrame.frames.length) return;
		const point = framePressPoint(
			mouse,
			window.getContentBounds(),
			contents.getZoomFactor(),
		);
		if (point) contents.send(FRAME_PRESS_CHANNEL, point);
	});
}
