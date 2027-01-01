import type { ChatView } from "../chatView";

export type ScreenMode =
	| "failed-create"
	| "launching"
	| "fresh"
	| "blank"
	| "live";

/** What the body shows and where a sent message goes; render and submit both read it. */
export function screenMode(state: {
	failedCreate: boolean;
	launching: boolean;
	freshChat: boolean;
	blankChat: boolean;
}): ScreenMode {
	if (state.failedCreate) return "failed-create";
	if (state.launching) return "launching";
	if (state.freshChat) return "fresh";
	if (state.blankChat) return "blank";
	return "live";
}

/** A chat that does not exist yet: the body is its launch view. */
export function showsLaunchView(mode: ScreenMode): boolean {
	return (
		mode === "failed-create" ||
		mode === "launching" ||
		mode === "fresh" ||
		mode === "blank"
	);
}

/** A message waits in the queue until the chat it was typed into answers. */
export function queuesMessage(
	mode: ScreenMode,
	chat: ChatView | null,
): boolean {
	return mode === "launching" || mode === "fresh" || chat === "stored";
}
