import { msg } from "@lingui/core/macro";
import type { SideChat } from "@superset/chat/protocol";
import { i18n } from "@superset/i18n";
import type { ChatPaneData } from "../../types";

export function sideChatLabel({ title }: Pick<SideChat, "title">): string {
	return title
		? i18n._(msg({ message: `Side chat: ${title}` }))
		: i18n._(msg({ message: "Side chat" }));
}

/** The chat's name when the user did not give it one. */
export function chatPaneLabel(data: ChatPaneData): string | undefined {
	return data.sideChat ? sideChatLabel(data.sideChat) : data.chatTitle;
}
