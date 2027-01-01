import type { ChatSession } from "@superset/chat/react";
import { useMemo } from "react";
import type { ActivityBodies } from "../../../../stores/chatActivityStore";

/** The host reads the bodies of a chat it sent. While a cloud box does not answer, the API reads them from the stored copy. */
export function useShownBodies(
	{
		snapshot,
		requestItemBodies,
		itemBodiesStatus,
		retryItemBodies,
	}: Pick<
		ChatSession,
		"snapshot" | "requestItemBodies" | "itemBodiesStatus" | "retryItemBodies"
	>,
	stored: ActivityBodies,
	hostAnswers: boolean,
): ActivityBodies {
	const live = useMemo(
		() => ({
			request: requestItemBodies,
			status: itemBodiesStatus,
			retry: retryItemBodies,
		}),
		[requestItemBodies, itemBodiesStatus, retryItemBodies],
	);
	return hostAnswers && snapshot.items.size > 0 ? live : stored;
}
