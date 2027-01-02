import type { QueryClient } from "@tanstack/react-query";
import { clearWarmTerminals } from "@/lib/terminal/warmTerminalCache";
import { useComposerDraftsStore } from "@/screens/(authenticated)/stores/composerDraftsStore";

export function signOutOfAccount(
	queryClient: QueryClient,
	signOut: () => Promise<unknown>,
) {
	// Expo clears the local session before sending the request, which can fail offline.
	queryClient.clear();
	// Cached scrollback belongs to the account that just left.
	clearWarmTerminals();
	useComposerDraftsStore.getState().clearAllDrafts();
	return signOut();
}
