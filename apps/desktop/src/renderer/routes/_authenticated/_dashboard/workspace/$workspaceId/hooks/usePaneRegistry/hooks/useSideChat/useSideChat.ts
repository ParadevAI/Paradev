import { useLingui } from "@lingui/react/macro";
import type { CreatePaneInput, Pane } from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { useCallback, useRef } from "react";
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
	const opening = useRef(new Set<string>());

	return useCallback(
		async (source, question, place) => {
			const data = source.data as ChatPaneData;
			const { sessionId } = data;
			if (!sessionId || opening.current.has(sessionId)) return false;
			opening.current.add(sessionId);
			let copyId: string | undefined;
			const toastId = toast.loading(t({ message: "Opening side chat…" }));
			try {
				const main = await transport.getSession({ sessionId });
				if (main.session && !("sideChat" in main.session)) {
					toast.error(t({ message: "Update this host to open a side chat" }));
					return false;
				}
				if (!main.live) {
					toast.error(
						t({
							message: "This chat isn't running yet. Open it, then try again.",
						}),
					);
					return false;
				}
				const title = data.sideChat
					? data.sideChat.title
					: (source.titleOverride ?? data.chatTitle);
				const forked = await forkChatSession(sessionId, {
					sideChat: title ? { title } : {},
				});
				if (!forked) return false;
				copyId = forked.sessionId;
				const { modeId } = forked;
				if (!modeId)
					throw new Error(
						"the host did not say which mode the side chat started in",
					);
				place({
					kind: "chat-v3",
					data: {
						...forkedChatPaneData(data, forked),
						chatModeId: modeId,
						sideChat: { modeId, ...(title ? { title } : {}) },
						...(question ? { pendingPrompt: question } : {}),
					} satisfies ChatPaneData,
				});
				return true;
			} catch (error) {
				console.error("[side-chat] could not open", error);
				if (copyId) {
					void transport
						.closeSession({ sessionId: copyId })
						.catch((closeError: unknown) =>
							console.warn("[side-chat] could not close the copy", closeError),
						);
				}
				toast.error(t({ message: "Couldn't open the side chat" }));
				return false;
			} finally {
				opening.current.delete(sessionId);
				toast.dismiss(toastId);
			}
		},
		[transport, forkChatSession, t],
	);
}
