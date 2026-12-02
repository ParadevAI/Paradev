interface Focusable {
	focus: (options?: FocusOptions) => void;
	blur: () => void;
	isConnected: boolean;
}

interface AgentFocusReturnOptions {
	activeElement: () => Focusable | null;
	/** How long after a press the webview may still take focus. */
	graceMs?: number;
	stepMs?: number;
	schedule?: (callback: () => void, ms: number) => void;
}

interface PressState {
	/** Null when the user was already in the webview: focus stays there. */
	before: Focusable | null;
	userInWebview: boolean;
	inFlight: number;
	watching: boolean;
}

/**
 * An agent's pointer press makes Chromium move keyboard focus into the pane's
 * webview, and no DOM event reports it. This remembers where focus was when
 * the press started and puts it back once the webview has taken it.
 */
export function createAgentFocusReturn({
	activeElement,
	graceMs = 150,
	stepMs = 10,
	schedule = (callback, ms) => {
		setTimeout(callback, ms);
	},
}: AgentFocusReturnOptions) {
	const presses = new Map<string, PressState>();

	const giveBack = (state: PressState, webview: Focusable) => {
		if (state.userInWebview || activeElement() !== webview) return;
		webview.blur();
		if (state.before?.isConnected) state.before.focus({ preventScroll: true });
	};

	const watch = (paneId: string, webview: Focusable, left: number) => {
		const state = presses.get(paneId);
		if (!state) return;
		giveBack(state, webview);
		if (left <= 0 && state.inFlight === 0) {
			presses.delete(paneId);
			return;
		}
		schedule(() => watch(paneId, webview, left - stepMs), stepMs);
	};

	return {
		pressStarted(paneId: string, webview: Focusable) {
			const state = presses.get(paneId);
			if (state) {
				state.inFlight += 1;
				return;
			}
			const active = activeElement();
			presses.set(paneId, {
				before: active === webview ? null : active,
				userInWebview: active === webview,
				inFlight: 1,
				watching: false,
			});
		},
		pressEnded(paneId: string, webview: Focusable, returnFocus: boolean) {
			const state = presses.get(paneId);
			if (!state) return;
			state.inFlight = Math.max(0, state.inFlight - 1);
			if (!returnFocus) {
				if (state.inFlight === 0 && !state.watching) presses.delete(paneId);
				return;
			}
			if (state.watching) return;
			state.watching = true;
			watch(paneId, webview, graceMs);
		},
		forget(paneId: string) {
			presses.delete(paneId);
		},
	};
}
