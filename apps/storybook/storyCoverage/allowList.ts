const CHAT_PANE =
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components";

/** Component folders that cannot have a story yet, with the blocker. */
export const NO_STORY_ALLOWED: Record<string, string> = {
	[`${CHAT_PANE}/ChatSession/components/SessionView`]:
		"Needs a live SessionClient from useChatSession. Stories have no host-service chat session.",
	[`${CHAT_PANE}/ChatPane/components/AcpChatPane`]:
		"Starts and watches a host-service ACP session (useChatSessionLiveness, useHostServiceInfo). Stories have no host-service.",
	"apps/desktop/src/renderer/routes/_authenticated/_dashboard/chats/components/ChatsStoreBridge":
		"Renders no UI. It runs the chats store for the active organization.",
	"packages/chat-ui/src/components/PromptInput/components/CodeFencePlugin":
		"A Lexical plugin with no UI. The PromptInput stories show its result.",
};

export const MOBILE_NO_STORY_ALLOWED: Record<string, string> = {};
