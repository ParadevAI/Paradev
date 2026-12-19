type InputEventSource = Pick<Electron.WebContents, "on" | "off">;

/** Chromium's transient user activation lasts about this long. */
export const GUEST_GESTURE_WINDOW_MS = 5_000;

export interface GuestGesture {
	/** True once per mouse press or key press in the current document in the last few seconds. */
	consume: () => boolean;
	dispose: () => void;
}

/**
 * Tracks real input in a guest. Electron emits these events from the input
 * pipeline, so page script cannot fake them.
 */
export function trackGuestGesture(
	wc: InputEventSource,
	now: () => number = () => performance.now(),
): GuestGesture {
	let lastAt = Number.NEGATIVE_INFINITY;
	const onMouse = (_event: Electron.Event, mouse: Electron.MouseInputEvent) => {
		if (mouse.type === "mouseDown") lastAt = now();
	};
	const onKey = (_event: Electron.Event, input: Electron.Input) => {
		if (input.type === "keyDown") lastAt = now();
	};
	const onDocumentCommit = () => {
		lastAt = Number.NEGATIVE_INFINITY;
	};
	wc.on("before-mouse-event", onMouse);
	wc.on("before-input-event", onKey);
	wc.on("did-navigate", onDocumentCommit);
	return {
		consume: () => {
			const fresh = now() - lastAt <= GUEST_GESTURE_WINDOW_MS;
			lastAt = Number.NEGATIVE_INFINITY;
			return fresh;
		},
		dispose: () => {
			try {
				wc.off("before-mouse-event", onMouse);
				wc.off("before-input-event", onKey);
				wc.off("did-navigate", onDocumentCommit);
			} catch {
				// webContents may be destroyed
			}
		},
	};
}
