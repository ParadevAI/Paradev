import {
	emptySnapshot,
	type SessionSnapshot,
	type StoredItem,
	withSettledBodies,
} from "@superset/chat/core";
import { useMemo } from "react";

/** The shown chat with tool bodies the API read. A streamed delta keeps the items' identity. */
export function useFilledHistory(
	history: SessionSnapshot,
	bodies: readonly StoredItem[],
): SessionSnapshot {
	const { items, session } = history;
	const filled = useMemo(
		() =>
			withSettledBodies({ ...emptySnapshot(), items, session }, bodies).items,
		[items, session, bodies],
	);
	return useMemo(
		() => (filled === items ? history : { ...history, items: filled }),
		[filled, items, history],
	);
}
