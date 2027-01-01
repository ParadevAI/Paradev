import { useLingui } from "@lingui/react/macro";
import type {
	ComposerEdit,
	ComposerHandle,
	ComposerProps,
} from "@superset/composer";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { Alert } from "react-native";
import { errorCopy } from "@/lib/errors";
import { useMessageEditStore } from "../../../../stores/messageEditStore";

/** The edit of the open chat, as the composer draws it. Undefined while none is open. */
export function useComposerEdit({
	sessionId,
	composerRef,
	onSave,
}: {
	sessionId: string | null;
	composerRef: RefObject<ComposerHandle | null>;
	/** Resolves to the chat that replaces the edited one, or null when nothing was sent. */
	onSave: () => Promise<string | null>;
}):
	| (Required<
			Pick<
				ComposerProps,
				"edit" | "onEditChange" | "onEditSubmit" | "onEditCancel"
			>
	  > & { isSending: boolean })
	| undefined {
	const { t } = useLingui();
	const messageId = useMessageEditStore((state) =>
		sessionId ? state.edits[sessionId]?.message.id : undefined,
	);
	const isSending = useMessageEditStore(
		(state) => sessionId !== null && state.sending[sessionId] === true,
	);
	const id = sessionId && messageId ? `${sessionId}:${messageId}` : undefined;

	const shown = useRef({ sessionId, id });
	const openChat = useRef(sessionId);
	openChat.current = sessionId;
	useEffect(() => {
		const started = id !== undefined && shown.current.id !== id;
		const sameChat = shown.current.sessionId === sessionId;
		shown.current = { sessionId, id };
		if (started && sameChat) composerRef.current?.focus();
	}, [sessionId, id, composerRef]);

	const edit = useMemo<ComposerEdit | undefined>(
		() =>
			sessionId && id
				? {
						id,
						text: useMessageEditStore.getState().edits[sessionId]?.text ?? "",
						title: t({ message: "Editing message" }),
						note: t({ message: "Later messages are removed." }),
						cancelLabel: t({ message: "Cancel edit" }),
						saveLabel: t({ message: "Save edit" }),
					}
				: undefined,
		[sessionId, id, t],
	);
	if (!edit || !sessionId) return undefined;

	const setText = (text: string) =>
		useMessageEditStore.getState().setText(sessionId, text);
	return {
		edit,
		isSending,
		onEditChange: (changedId, text) => {
			if (changedId === id) setText(text);
		},
		onEditSubmit: async (text) => {
			setText(text);
			try {
				const next = await onSave();
				const open = openChat.current;
				if (next && (open === sessionId || open === next))
					composerRef.current?.blur();
			} catch (cause) {
				Alert.alert(
					t({ message: "Couldn't edit the message" }),
					errorCopy(cause),
				);
			}
		},
		onEditCancel: () => {
			useMessageEditStore.getState().cancel(sessionId);
			composerRef.current?.blur();
		},
	};
}
