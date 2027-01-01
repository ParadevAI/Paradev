import type { Chat, ChatState, DevScope, Message } from "@superset/chats-core";
import { type ComponentProps, createContext, useContext } from "react";
import type { ChatsStore } from "../../../../../../../hooks/useChatsStore";
import type { ChatDetailsPanel } from "../../../../../ChatDetailsPanel";
import type { MessageActions } from "../../../../../MessageItem";
import type { SidePaneData } from "../../../../types";

/** The chat that the tabs beside the conversation show parts of, and what they do in it. */
export interface SidePanelContent {
	state: ChatState;
	chat: Chat;
	title: string;
	now: Date;
	chats: ChatsStore;
	triggers: ComponentProps<typeof ChatDetailsPanel>["triggers"];
	/** Every loaded message of the chat and its threads. */
	findMessage: (messageId: string) => Message | undefined;
	/** The Dev whose tasks and triggers the lists show. */
	scope: DevScope | undefined;
	onScope: (scope: DevScope) => void;
	open: Pick<MessageActions, "details" | "openTask" | "openTrigger">;
	openPane: (data: SidePaneData) => void;
	/** Moves a task from here to a tab of its own; absent while the server has no threads. */
	onExpandTask?: (taskId: string) => void;
	onOpenThread?: (threadId: string) => void;
	onShowMessage: (messageId: string) => void;
	onSend: (text: string) => void;
}

const SidePanelContext = createContext<SidePanelContent | null>(null);

export const SidePanelProvider = SidePanelContext.Provider;

export function useSidePanelContent(): SidePanelContent {
	const content = useContext(SidePanelContext);
	if (!content)
		throw new Error(
			"useSidePanelContent must be used within SidePanelProvider",
		);
	return content;
}
