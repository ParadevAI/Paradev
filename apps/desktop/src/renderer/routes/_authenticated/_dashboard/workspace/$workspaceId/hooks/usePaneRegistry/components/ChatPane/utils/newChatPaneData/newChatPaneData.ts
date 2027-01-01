import type { SideChat } from "@superset/chat/protocol";
import type { ChatPaneData } from "../../../../../../types";

/** The chat that `/clear` opens. From a side chat it is a side chat too, so it starts ask-only. */
export function newChatPaneData({
	agentId,
	label,
	sideChat,
}: {
	agentId: string;
	label: string | undefined;
	sideChat: SideChat | undefined;
}): ChatPaneData {
	return {
		terminalId: crypto.randomUUID(),
		sessionId: null,
		agent: { id: agentId },
		...(label ? { chatTitle: label } : {}),
		...(sideChat ? { sideChat } : {}),
	};
}
