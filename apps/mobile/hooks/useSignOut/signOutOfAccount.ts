import type { QueryClient } from "@tanstack/react-query";
import { clearWarmTerminals } from "@/lib/terminal/warmTerminalCache";
import {
	clearSavedPrompts,
	type PromptStorage,
} from "@/screens/(authenticated)/workspace/[id]/BackgroundChats/utils/keepSavedPrompts";
import { useBackgroundChatsStore } from "@/screens/(authenticated)/workspace/[id]/stores/backgroundChatsStore";
import { usePendingPromptsStore } from "@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore";

export function signOutOfAccount(
	queryClient: QueryClient,
	signOut: () => Promise<unknown>,
	promptStorage: PromptStorage,
) {
	// Expo clears the local session before sending the request, which can fail offline.
	queryClient.clear();
	// Cached scrollback belongs to the account that just left.
	clearWarmTerminals();
	// Unsent prompts are saved on the device, and belong to that account too.
	usePendingPromptsStore.getState().reset();
	useBackgroundChatsStore.getState().reset();
	void clearSavedPrompts(promptStorage);
	return signOut();
}
