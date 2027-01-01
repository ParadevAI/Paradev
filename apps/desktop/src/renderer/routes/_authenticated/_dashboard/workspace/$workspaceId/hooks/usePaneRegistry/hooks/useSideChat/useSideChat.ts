import { useLingui } from "@lingui/react/macro";
import { deriveTimeline, snapshotFromOutline } from "@superset/chat/core";
import type { CreatePaneInput, Pane } from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { useCallback, useRef } from "react";
import type { ChatPaneData, PaneViewerData } from "../../../../types";
import { useChatWiring } from "../../components/ChatSession/hooks/useSessionClient";
import { promptCount } from "../../utils/copiedTurns";
import { forkedChatPaneData } from "../../utils/forkedChatPaneData";
import { useForkChatSession } from "../useForkChatSession";
import { askOnlyModeId } from "./utils/askOnlyModeId";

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
	const opening = useRef(false);

	return useCallback(
		async (source, question, place) => {
			const data = source.data as ChatPaneData;
			if (!data.sessionId || opening.current) return false;
			opening.current = true;
			let copyId: string | undefined;
			let failure = t({ message: "Couldn't open the side chat" });
			const toastId = toast.loading(t({ message: "Opening side chat…" }));
			try {
				const main = await transport.getOutline({ sessionId: data.sessionId });
				const modeId = askOnlyModeId(
					main.ok
						? snapshotFromOutline(main.outline).session?.availableModes
						: undefined,
				);
				if (!modeId) {
					toast.error(t({ message: "This agent can't open a side chat" }));
					return false;
				}
				const forked = await forkChatSession(data.sessionId, modeId);
				if (!forked) return false;
				copyId = forked.sessionId;
				const copy = await transport.getOutline({ sessionId: copyId });
				if (!copy.ok) throw new Error(copy.reset);
				const copied = snapshotFromOutline(copy.outline);
				if (copied.session?.modeId !== modeId) {
					failure = t({ message: "Update this host to open a side chat" });
					throw new Error("the copy did not start in the ask-only mode");
				}
				const title = data.sideChat
					? data.sideChat.title
					: (source.titleOverride ?? data.chatTitle);
				place({
					kind: "chat-v3",
					titleOverride: title
						? t({ message: `Side chat: ${title}` })
						: t({ message: "Side chat" }),
					data: {
						...forkedChatPaneData(data, forked),
						chatModeId: modeId,
						sideChat: {
							...(title ? { title } : {}),
							copiedPrompts: promptCount(deriveTimeline(copied)),
						},
						...(question ? { pendingPrompt: question } : {}),
					} satisfies ChatPaneData,
				});
				return true;
			} catch (error) {
				console.error("[side-chat] could not open", error);
				if (copyId)
					void transport.closeSession({ sessionId: copyId }).catch(() => {});
				toast.error(failure);
				return false;
			} finally {
				opening.current = false;
				toast.dismiss(toastId);
			}
		},
		[transport, forkChatSession, t],
	);
}
