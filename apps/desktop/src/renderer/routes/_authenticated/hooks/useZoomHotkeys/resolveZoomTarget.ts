type ZoomTarget =
	| { kind: "terminal" }
	| { kind: "browser"; paneId: string }
	| { kind: "app" };

/**
 * What a zoom shortcut acts on, from keyboard focus: a browser pane's page
 * (its keystroke is forwarded while the page keeps focus), xterm's hidden
 * textarea for a terminal, anything else the whole app.
 */
export function resolveZoomTarget(
	active: Element | null,
	focusedBrowserPaneId: string | null,
): ZoomTarget {
	if (focusedBrowserPaneId) {
		return { kind: "browser", paneId: focusedBrowserPaneId };
	}
	if (active?.classList.contains("xterm-helper-textarea")) {
		return { kind: "terminal" };
	}
	return { kind: "app" };
}
