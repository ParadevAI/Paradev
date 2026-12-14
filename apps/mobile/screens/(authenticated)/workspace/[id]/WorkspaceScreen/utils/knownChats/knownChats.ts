import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";

/**
 * The API's stored chats, plus the remembered tab when it was a chat: the API lists only a workspace's newest chats.
 * A chat that replaced another has started on the box, so it counts before the box lists it.
 */
export function knownChats(state: {
	storedChats: ReadonlySet<string> | null;
	rememberedTerminalId: string | undefined;
	rememberedKind: SessionTabKind | undefined;
	replacements: Readonly<Record<string, string>>;
}): ReadonlySet<string> | null {
	const { storedChats, rememberedTerminalId } = state;
	if (storedChats === null) return null;
	const extra = Object.keys(state.replacements).filter(
		(id) => state.replacements[id] !== id && !storedChats.has(id),
	);
	if (
		state.rememberedKind === "chat" &&
		rememberedTerminalId &&
		!storedChats.has(rememberedTerminalId)
	)
		extra.push(rememberedTerminalId);
	return extra.length === 0 ? storedChats : new Set([...storedChats, ...extra]);
}
