import { useLingui } from "@lingui/react/macro";
import type { CreatePaneInput, Pane } from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { useCallback } from "react";
import type { ChatPaneData, PaneViewerData } from "../../../../types";
import { useChatWiring } from "../../components/ChatSession/hooks/useSessionClient";
import { forkedChatPaneData } from "../../utils/forkedChatPaneData";
import { useForkChatSession } from "../useForkChatSession";

export type OpenSideChat = (
	source: Pane<PaneViewerData>,
	question: string,
	place: (pane: CreatePaneInput<PaneViewerData>) => void,
) => Promise<boolean>;

/** Forks a chat in an ask-only mode. Explains a failure in a toast and resolves to false. */
export function useSideChat(workspaceId: string): OpenSideChat {
	const { t } = useLingui();
	const { transport } = useChatWiring();
	const forkChatSession = useForkChatSession(workspaceId);

	return useCallback(
		async (source, question, place) => {
			const data = source.data as ChatPaneData;
			const { sessionId } = data;
			if (!sessionId) return false;
			const closeCopy = (copyId: string) =>
				void transport
					.closeSession({ sessionId: copyId })
					.catch((error: unknown) =>
						console.warn("[side-chat] could not close the copy", error),
					);
			let copyId: string | undefined;
			const toastId = toast.loading(t({ message: "Opening side chat…" }));
			try {
				const forked = await forkChatSession(sessionId, { askOnly: true });
				if (!forked) return false;
				copyId = forked.sessionId;
				const { modeId } = forked;
				if (!modeId) {
					closeCopy(forked.sessionId);
					toast.error(
						t({
							message: "Update this host to open a side chat",
						}),
					);
					return false;
				}
				const title = data.sideChat
					? data.chatTitle
					: (source.titleOverride ?? data.chatTitle);
				place({
					kind: "chat-v3",
					titleOverride: title
						? t({ message: `Side chat: ${title}` })
						: t({ message: "Side chat" }),
					data: {
						...forkedChatPaneData(data, forked),
						...(title ? { chatTitle: title } : {}),
						chatModeId: modeId,
						sideChat: true,
						...(question ? { pendingPrompt: question } : {}),
					} satisfies ChatPaneData,
				});
				return true;
			} catch (error) {
				console.error("[side-chat] could not open", error);
				if (copyId) closeCopy(copyId);
				toast.error(t({ message: "Couldn't open the side chat" }));
				return false;
			} finally {
				toast.dismiss(toastId);
			}
		},
		[transport, forkChatSession, t],
	);
}
