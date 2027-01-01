/** A tap on an enabled Send always does something: an unreachable host is reported, not ignored. */
export function reviewSendState(review: {
	commentCount: number;
	sending: boolean;
	hostKnown: boolean;
	isResolving: boolean;
}): "disabled" | "unreachable" | "ready" {
	if (review.commentCount === 0 || review.sending) return "disabled";
	if (review.hostKnown) return "ready";
	return review.isResolving ? "disabled" : "unreachable";
}
