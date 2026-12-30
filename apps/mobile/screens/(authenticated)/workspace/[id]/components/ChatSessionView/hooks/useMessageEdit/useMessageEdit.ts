import { useLingui } from "@lingui/react/macro";
import {
	parseAttachmentTags,
	type SessionSnapshot,
	userMessageText,
} from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { randomUUID } from "expo-crypto";
import { useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import { getChatTransport } from "@/lib/chat";
import { errorCopy, isTransportError } from "@/lib/errors";
import { useMessageEditStore } from "../../../../stores/messageEditStore";
import { rewindChat } from "../../utils/rewindChat";

interface UnsentEdit {
	itemId: string;
	text: string;
	commandId: string;
}

/** Opens the edit sheet on a sent message and rewinds the chat when it sends. */
export function useMessageEdit(options: {
	sessionId: string;
	workspaceId: string;
	hostUrl: string;
	snapshot: SessionSnapshot;
	running: boolean;
	onOpenSession: (sessionId: string) => void;
}): (message: UserMessage) => void {
	const { t } = useLingui();
	const router = useRouter();
	const latest = useRef(options);
	latest.current = options;
	const unsent = useRef<UnsentEdit | null>(null);

	return useCallback(
		(message: UserMessage) => {
			const { sessionId, workspaceId, hostUrl } = latest.current;
			const refuseWhileRunning = () => {
				if (!latest.current.running) return false;
				Alert.alert(t({ message: "Stop the agent before you edit a message" }));
				return true;
			};
			if (refuseWhileRunning()) return;

			const send = async (text: string) => {
				if (refuseWhileRunning()) return false;
				const last = unsent.current;
				const attempt =
					last?.itemId === message.id && last.text === text
						? last
						: { itemId: message.id, text, commandId: randomUUID() };
				unsent.current = attempt;
				try {
					const next = await rewindChat({
						transport: getChatTransport(hostUrl),
						workspaceId,
						sessionId,
						commandId: attempt.commandId,
						snapshot: latest.current.snapshot,
						message,
						text,
					});
					unsent.current = null;
					latest.current.onOpenSession(next);
					return true;
				} catch (error) {
					// The host replays its answer to a repeated id, so only a lost answer keeps it.
					if (!isTransportError(error))
						unsent.current = { ...attempt, commandId: randomUUID() };
					Alert.alert(
						t({ message: "Couldn't edit the message" }),
						isMissingProcedureError(error)
							? t({ message: "This host needs an update" })
							: errorCopy(error),
					);
					return false;
				}
			};

			const last = unsent.current;
			useMessageEditStore.getState().open({
				text:
					last?.itemId === message.id
						? last.text
						: parseAttachmentTags(userMessageText(message)).text,
				send,
			});
			router.push(`/(authenticated)/workspace/${workspaceId}/edit-message`);
		},
		[router, t],
	);
}
