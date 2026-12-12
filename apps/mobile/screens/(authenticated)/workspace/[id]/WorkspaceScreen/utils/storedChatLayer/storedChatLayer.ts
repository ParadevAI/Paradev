/**
 * The stored chat stays drawn over the live chat until the live one is drawn,
 * so the hand-over shows no empty list and no scroll. Desktop draws the stored
 * chat with the live chat's own transcript, so it moves nothing either.
 */
export function storedChatLayer({
	stored,
	live,
	storedShownFor,
	liveDrawnFor,
	sessionId,
}: {
	stored: boolean;
	live: boolean;
	storedShownFor: string | null;
	liveDrawnFor: string | null;
	sessionId: string | null;
}): boolean {
	if (stored) return true;
	return (
		live &&
		sessionId !== null &&
		storedShownFor === sessionId &&
		liveDrawnFor !== sessionId
	);
}
