import type { ChatSession } from "@superset/chat/react";
import { useMemo } from "react";
import type { ActivityBodies } from "../../../../stores/chatActivityStore";

/** The host reads the bodies of a chat it sent; until then the stored copy shows, and the API reads them. */
export function useShownBodies(
	{
		snapshot,
		requestItemBodies,
	}: Pick<ChatSession, "snapshot" | "requestItemBodies">,
	stored: ActivityBodies,
): ActivityBodies {
	const live = useMemo(
		() => ({ request: requestItemBodies }),
		[requestItemBodies],
	);
	return snapshot.items.size > 0 ? live : stored;
}
