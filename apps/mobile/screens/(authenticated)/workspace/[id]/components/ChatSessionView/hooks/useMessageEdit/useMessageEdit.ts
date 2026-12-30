import { useLingui } from "@lingui/react/macro";
import type { SessionSnapshot } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { randomUUID } from "expo-crypto";
import { useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import { getChatTransport } from "@/lib/chat";
import { errorCopy, isTransportError } from "@/lib/errors";
import {
	followEditedChat,
	useMessageEditStore,
} from "../../../../stores/messageEditStore";
import { rewindChat } from "../../utils/rewindChat";
import { useEditAttempts } from "./hooks/useEditAttempts";

/** Opens the edit sheet on a sent message and rewinds the chat when it sends. */
export function useMessageEdit({
	sessionId,
	workspaceId,
	hostUrl,
	snapshot,
	running,
}: {
	sessionId: string;
	workspaceId: string;
	hostUrl: string;
	snapshot: SessionSnapshot;
	running: boolean;
}): { editMessage: (message: UserMessage) => void; sending: boolean } {
	const { t } = useLingui();
	const router = useRouter();
	const transport = getChatTransport(hostUrl);
	const { draft, send, sending } = useEditAttempts({
		sessionId,
		running,
		rewind: (edit) =>
			rewindChat({ ...edit, transport, workspaceId, sessionId, snapshot }),
		closeSession: (id) =>
			void transport
				.closeSession({ sessionId: id })
				.catch((error: unknown) =>
					console.warn("[chat] could not close the edited chat", error),
				),
		onEdited: (editedId, nextId) =>
			followEditedChat({ workspaceId, editedId, nextId }),
		isAnswerLost: isTransportError,
		mintId: randomUUID,
	});
	const runningRef = useRef(running);
	runningRef.current = running;

	const editMessage = useCallback(
		(message: UserMessage) => {
			const askToStop = () =>
				Alert.alert(t({ message: "Stop the agent before you edit a message" }));
			if (runningRef.current) {
				askToStop();
				return;
			}
			useMessageEditStore.getState().open({
				text: draft(message),
				send: async (text) => {
					const result = await send(message, text);
					if (result.status === "running") askToStop();
					if (result.status === "failed")
						Alert.alert(
							t({ message: "Couldn't edit the message" }),
							isMissingProcedureError(result.error)
								? t({ message: "This host needs an update" })
								: errorCopy(result.error),
						);
					return result.status === "sent";
				},
			});
			router.navigate(`/(authenticated)/workspace/${workspaceId}/edit-message`);
		},
		[draft, send, router, workspaceId, t],
	);

	return { editMessage, sending };
}
