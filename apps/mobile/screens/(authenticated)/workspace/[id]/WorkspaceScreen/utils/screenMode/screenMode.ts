export type ScreenMode =
	| "failed-create"
	| "launching"
	| "fresh"
	| "blank"
	| "stored"
	| "closed"
	| "live";

/** What the body shows and where a sent message goes; render and submit both read it. */
export function screenMode(state: {
	failedCreate: boolean;
	launching: boolean;
	freshChat: boolean;
	blankChat: boolean;
	storedChat: boolean;
	chatClosed: boolean;
}): ScreenMode {
	if (state.failedCreate) return "failed-create";
	if (state.launching) return "launching";
	if (state.freshChat) return "fresh";
	if (state.blankChat) return "blank";
	if (state.storedChat) return "stored";
	if (state.chatClosed) return "closed";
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
export function queuesMessage(mode: ScreenMode): boolean {
	return (
		mode === "launching" ||
		mode === "fresh" ||
		mode === "stored" ||
		mode === "closed"
	);
}
