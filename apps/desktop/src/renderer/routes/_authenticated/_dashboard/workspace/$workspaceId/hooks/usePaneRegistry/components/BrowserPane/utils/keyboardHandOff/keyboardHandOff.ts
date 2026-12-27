const WATCH_FRAMES = 30;

export interface KeyboardHandOffDeps {
	replay: () => boolean;
	focusHost: () => void;
	nextFrame?: (callback: () => void) => void;
	doc?: Document;
}

/**
 * A page pane is a native view, so host UI that a shortcut opens does not get
 * the keyboard with a DOM focus call. The window takes it when that UI takes
 * the DOM focus.
 */
export function replayWithKeyboardHandOff({
	replay,
	focusHost,
	nextFrame = requestAnimationFrame,
	doc = document,
}: KeyboardHandOffDeps): void {
	const before = doc.activeElement;
	if (!replay()) return;

	let frames = 0;
	const watch = () => {
		const active = doc.activeElement;
		if (active && active !== before && active !== doc.body) {
			focusHost();
			return;
		}
		frames += 1;
		if (frames < WATCH_FRAMES) nextFrame(watch);
	};
	watch();
}
