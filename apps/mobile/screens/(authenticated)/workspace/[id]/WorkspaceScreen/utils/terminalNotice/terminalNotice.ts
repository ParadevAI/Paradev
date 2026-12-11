import type { TerminalConnectionState } from "../../../components/TerminalWebView";

/** The terminal's connection state worth a bar; the first connect after a wake is not. */
export function terminalNotice({
	terminalShown,
	state,
	afterWake,
}: {
	terminalShown: boolean;
	state: TerminalConnectionState;
	afterWake: boolean;
}): TerminalConnectionState | null {
	if (!terminalShown) return null;
	if (state === "connecting" && afterWake) return null;
	return state;
}
