import type { PluginCardRequest } from "../../components/PluginConnectCardView";

/**
 * Whether the request was met after the agent made it, so the chat has something to continue.
 * A card that was not on screen at that time can know it only for a missing permission:
 * only a login newer than the one that failed meets that request.
 */
export function metAfterRequest({
	request,
	satisfied,
	sawUnmet,
	latest,
}: {
	request: PluginCardRequest;
	satisfied: boolean;
	/** The card was on screen while the request was not met. */
	sawUnmet: boolean;
	/** Nothing from the user came after the call. */
	latest: boolean;
}): boolean {
	if (!satisfied) return false;
	if (sawUnmet) return true;
	return request.reason === "missing_permission" && latest;
}
