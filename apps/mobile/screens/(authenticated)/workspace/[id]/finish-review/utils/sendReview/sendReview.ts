import {
	type DraftComment,
	useDraftCommentsStore,
} from "../../../stores/draftCommentsStore";

/** Sends a review and then drops its drafts. A failed send keeps them. */
export async function sendReview({
	workspaceId,
	comments,
	send,
}: {
	workspaceId: string;
	comments: readonly DraftComment[];
	send: () => Promise<unknown>;
}): Promise<void> {
	await send();
	useDraftCommentsStore.getState().removeSent(workspaceId, comments);
}
