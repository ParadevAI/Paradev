import { clearSnapshots } from "@superset/chat/react";
import { type ChatStore, chatStore } from "../../chatStore";

/** Removes the outgoing account's chats from memory and from this device. */
export function forgetChats(store: ChatStore = chatStore): void {
	clearSnapshots();
	store.signOut();
}
