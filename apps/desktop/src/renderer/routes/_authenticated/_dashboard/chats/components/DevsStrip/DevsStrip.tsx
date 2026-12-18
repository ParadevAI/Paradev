import { chatRows } from "@superset/chats-core";
import { workingGroupIds } from "@superset/chats-sync";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useChats } from "../../hooks/useChats";
import { DevsStripView } from "./components/DevsStripView";

/** The viewer's Devs across the top of a sidebar, each one click from its chat. */
export function DevsStrip() {
	const chats = useChats();
	const navigate = useNavigate();
	const state = chats?.state ?? null;
	const turns = chats?.turns;
	const rows = useMemo(() => (state ? chatRows(state, "devs") : []), [state]);
	const working = useMemo(
		() => (turns ? workingGroupIds(turns) : new Set<string>()),
		[turns],
	);
	const open = useCallback(
		(chatId: string) =>
			void navigate({ to: "/chats/$chatId", params: { chatId } }),
		[navigate],
	);
	return <DevsStripView rows={rows} workingChatIds={working} onOpen={open} />;
}
