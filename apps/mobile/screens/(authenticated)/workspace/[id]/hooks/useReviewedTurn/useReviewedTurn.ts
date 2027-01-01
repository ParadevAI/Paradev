import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import type { ChatTurn } from "../useTurnChanges";

/** The turn the route narrows the changes to, or null for the whole workspace. */
export function useReviewedTurn(): ChatTurn | null {
	const { session, turn } = useLocalSearchParams<{
		session?: string;
		turn?: string;
	}>();
	return useMemo(
		() => (session && turn ? { sessionId: session, turnId: turn } : null),
		[session, turn],
	);
}
