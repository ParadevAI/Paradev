import { useLingui } from "@lingui/react/macro";
import type { SessionSnapshot } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { randomUUID } from "expo-crypto";
import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import { getChatTransport } from "@/lib/chat";
import { isTransportError } from "@/lib/errors";
import {
	followEditedChat,
	useMessageEditStore,
} from "../../../../stores/messageEditStore";
import { rewindChat } from "../../utils/rewindChat";
import { sendEdit } from "./utils/sendEdit";

/** Opens a sent message in the composer, and rewinds the chat when it is saved. */
export function useMessageEdit(options: {
	sessionId: string;
	workspaceId: string;
	/** Null while the chat has no host. */
	hostUrl: string | null;
	snapshot: SessionSnapshot;
	running: boolean;
	onStop: () => void;
	/** An edit hands the agent the messages before it, so all of them must be here. */
	ready: boolean;
}): {
	editingId: string | undefined;
	editMessage: ((message: UserMessage) => void) | undefined;
	/** Resolves to the chat that replaces this one, or null when the agent works. */
	saveEdit: () => Promise<string | null>;
} {
	const { t } = useLingui();
	const { sessionId, ready } = options;
	const latest = useRef(options);
	latest.current = options;
	const editingId = useMessageEditStore(
		(state) => state.edits[sessionId]?.message.id,
	);
	const sending = useMessageEditStore(
		(state) => state.sending[sessionId] === true,
	);

	const askToStop = useCallback(
		() =>
			Alert.alert(
				t({ message: "Stop the agent before you edit a message" }),
				undefined,
				[
					{ text: t({ message: "Cancel" }), style: "cancel" },
					{
						text: t({ message: "Stop" }),
						onPress: () => latest.current.onStop(),
					},
				],
			),
		[t],
	);

	const editMessage = useCallback(
		(message: UserMessage) => {
			if (latest.current.running) askToStop();
			else useMessageEditStore.getState().start(sessionId, message);
		},
		[sessionId, askToStop],
	);

	const saveEdit = useCallback(async () => {
		const { workspaceId, hostUrl, snapshot, running, ready } = latest.current;
		if (hostUrl === null || (!ready && !running))
			throw new Error(t({ message: "Wait until the chat has loaded." }));
		const transport = getChatTransport(hostUrl);
		const result = await sendEdit({
			sessionId,
			running,
			rewind: (attempt) =>
				rewindChat({
					...attempt,
					transport,
					workspaceId,
					sessionId,
					snapshot,
				}),
			closeSession: (id) =>
				void transport
					.closeSession({ sessionId: id })
					.catch((error: unknown) =>
						console.warn("[chat] could not close the edited chat", error),
					),
			onEdited: (nextId) =>
				followEditedChat({ workspaceId, editedId: sessionId, nextId }),
			isAnswerLost: isTransportError,
			mintId: randomUUID,
		});
		if (result.status === "running") askToStop();
		if (result.status === "failed")
			throw isMissingProcedureError(result.error)
				? new Error(t({ message: "This host needs an update" }))
				: result.error;
		return result.status === "sent" ? result.nextSessionId : null;
	}, [sessionId, askToStop, t]);

	return {
		editingId,
		editMessage: ready && !sending ? editMessage : undefined,
		saveEdit,
	};
}
