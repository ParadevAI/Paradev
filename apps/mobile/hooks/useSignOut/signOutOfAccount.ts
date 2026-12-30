import type { QueryClient } from "@tanstack/react-query";
import { forgetChats } from "@/lib/chat-store";
import { clearWarmTerminals } from "@/lib/terminal/warmTerminalCache";

export function signOutOfAccount(
	queryClient: QueryClient,
	signOut: () => Promise<unknown>,
) {
	// Expo clears the local session before sending the request, which can fail offline.
	queryClient.clear();
	// Cached scrollback and chats belong to the account that just left.
	clearWarmTerminals();
	forgetChats();
	return signOut();
}
