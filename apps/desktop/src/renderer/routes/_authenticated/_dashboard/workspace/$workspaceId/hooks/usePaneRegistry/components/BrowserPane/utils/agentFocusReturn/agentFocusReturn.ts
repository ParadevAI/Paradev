interface Focusable {
	focus: (options?: FocusOptions) => void;
	blur: () => void;
	isConnected: boolean;
}

interface FocusArrival {
	from: Focusable | null;
	at: number;
}

interface AgentFocusReturnOptions {
	now?: () => number;
	/** How long after a press the webview's focus event may still arrive. */
	graceMs?: number;
}

/**
 * An agent's pointer press makes Chromium move keyboard focus into the pane's
 * webview. This puts focus back where the user had it. A press that finds the
 * user already in the webview changes nothing.
 */
export function createAgentFocusReturn({
	now = Date.now,
	graceMs = 500,
}: AgentFocusReturnOptions = {}) {
	const arrivals = new Map<string, FocusArrival>();
	const awaited = new Map<string, { pressedAt: number; until: number }>();

	const giveBack = (paneId: string, webview: Focusable) => {
		const from = arrivals.get(paneId)?.from;
		arrivals.delete(paneId);
		awaited.delete(paneId);
		if (from?.isConnected) from.focus({ preventScroll: true });
		else webview.blur();
	};

	return {
		webviewFocused(paneId: string, webview: Focusable, from: Focusable | null) {
			const at = now();
			arrivals.set(paneId, { from, at });
			const press = awaited.get(paneId);
			if (!press) return;
			if (at <= press.until) giveBack(paneId, webview);
			else awaited.delete(paneId);
		},
		agentPressed(
			paneId: string,
			pressedAt: number,
			webview: Focusable,
			webviewHasFocus: boolean,
		) {
			if (!webviewHasFocus) {
				awaited.set(paneId, { pressedAt, until: now() + graceMs });
				return;
			}
			const arrival = arrivals.get(paneId);
			if (arrival && arrival.at >= pressedAt) giveBack(paneId, webview);
		},
		forget(paneId: string) {
			arrivals.delete(paneId);
			awaited.delete(paneId);
		},
	};
}
