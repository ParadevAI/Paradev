import type { TerminalConnectionState } from "../../../components/TerminalWebView/TerminalWebView.types";

/** A cloud box shows only a refusal, as desktop's pill does: its wake and reconnects are not outages. */
export function connectionShown({
	cloud,
	state,
}: {
	cloud: boolean;
	state: TerminalConnectionState;
}): TerminalConnectionState | null {
	return cloud && state !== "denied" ? null : state;
}
