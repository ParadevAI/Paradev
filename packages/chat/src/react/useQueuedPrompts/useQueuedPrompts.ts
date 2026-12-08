import { useMemo } from "react";
import type { SessionSnapshot } from "../../core";
import { deriveQueuedPrompts } from "../../core";
import type { UserMessage } from "../../protocol/items";

export function useQueuedPrompts(snapshot: SessionSnapshot): UserMessage[] {
	const { items } = snapshot;
	return useMemo(() => deriveQueuedPrompts({ items }), [items]);
}
