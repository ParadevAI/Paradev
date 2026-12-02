const WATCH_FRAMES = 30;

export interface KeyboardHandOffDeps {
	replay: () => boolean;
	focusHost: () => void;
	focusPane: () => void;
	nextFrame?: (callback: () => void) => void;
	doc?: Document;
}

const isHostControl = (doc: Document, element: Element | null) =>
	element !== null && element !== doc.body && element.isConnected;

/**
 * A page pane is a native view, so host UI that a shortcut opens does not get
 * the keyboard with a DOM focus call. The window gets the keyboard while that
 * UI has focus, and the page gets it back after.
 */
export function replayWithKeyboardHandOff({
	replay,
	focusHost,
	focusPane,
	nextFrame = requestAnimationFrame,
	doc = document,
}: KeyboardHandOffDeps): void {
	const before = doc.activeElement;
	if (!replay()) return;

	const giveBackWhenClosed = (opened: Element) => {
		const onFocusOut = () => {
			nextFrame(() => {
				if (isHostControl(doc, doc.activeElement)) return;
				doc.removeEventListener("focusout", onFocusOut, true);
				if (!opened.isConnected) focusPane();
			});
		};
		doc.addEventListener("focusout", onFocusOut, true);
	};

	let frames = 0;
	const watch = () => {
		const active = doc.activeElement;
		if (active && active !== before && isHostControl(doc, active)) {
			focusHost();
			giveBackWhenClosed(active);
			return;
		}
		frames += 1;
		if (frames < WATCH_FRAMES) nextFrame(watch);
	};
	watch();
}
