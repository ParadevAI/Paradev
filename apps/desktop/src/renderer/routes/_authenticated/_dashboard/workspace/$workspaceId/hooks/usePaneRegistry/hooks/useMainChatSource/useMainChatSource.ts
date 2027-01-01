import { useEffect, useMemo } from "react";
import {
	createMainChatTracker,
	type MainChatSource,
	type PaneStore,
} from "./utils/mainChatTracker";

/** Follows the chat that a side chat copies when it is opened from outside a chat. */
export function useMainChatSource(
	store: PaneStore,
	linkedStores?: readonly PaneStore[],
): MainChatSource {
	const tracker = useMemo(
		() => createMainChatTracker([store, ...(linkedStores ?? [])]),
		[store, linkedStores],
	);
	useEffect(() => tracker.track(), [tracker]);
	return tracker;
}
