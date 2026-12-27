import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";

/**
 * The API's stored chats, plus the remembered tab when it was a chat: the API lists only a workspace's newest chats.
 */
export function knownChats(state: {
	storedChats: ReadonlySet<string> | null;
	rememberedTerminalId: string | undefined;
	rememberedKind: SessionTabKind | undefined;
}): ReadonlySet<string> | null {
	const { storedChats, rememberedTerminalId } = state;
	if (storedChats === null) return null;
	if (
		state.rememberedKind !== "chat" ||
		!rememberedTerminalId ||
		storedChats.has(rememberedTerminalId)
	)
		return storedChats;
	return new Set([...storedChats, rememberedTerminalId]);
}
