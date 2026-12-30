import { parseAttachmentTags, userMessageText } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { useCallback, useEffect, useRef, useState } from "react";

interface Edit {
	message: UserMessage;
	text: string;
	commandId: string;
}

type EditResult =
	| { status: "sent" | "running" | "busy" }
	| { status: "failed"; error: unknown };

/** Sends one edit at a time, and keeps the text of a failed one for the next try. */
export function useEditAttempts(options: {
	sessionId: string;
	running: boolean;
	/** Resolves to the id of the chat that replaces this one. A repeated command id gives the same chat. */
	rewind: (edit: Edit) => Promise<string>;
	closeSession: (sessionId: string) => void;
	/** Not called once the chat has left the screen. */
	onOpenSession: (sessionId: string) => void;
	/** Whether the host may have done the work although no answer arrived. */
	isAnswerLost: (error: unknown) => boolean;
	mintId: () => string;
}) {
	const latest = useRef(options);
	latest.current = options;
	const unsent = useRef<{ itemId: string; text: string } | null>(null);
	const unanswered = useRef<Edit | null>(null);
	const inFlight = useRef(false);
	const [sending, setSending] = useState(false);
	const onScreen = useRef(false);
	useEffect(() => {
		onScreen.current = true;
		return () => {
			onScreen.current = false;
		};
	}, []);

	const draft = useCallback(
		(message: UserMessage): string =>
			unsent.current?.itemId === message.id
				? unsent.current.text
				: parseAttachmentTags(userMessageText(message)).text,
		[],
	);

	const send = useCallback(
		async (message: UserMessage, text: string): Promise<EditResult> => {
			const { sessionId, running, rewind, closeSession, isAnswerLost, mintId } =
				latest.current;
			if (inFlight.current) return { status: "busy" };
			if (running) return { status: "running" };
			inFlight.current = true;
			setSending(true);
			unsent.current = { itemId: message.id, text };

			const answer = async (edit: Edit): Promise<string> => {
				unanswered.current = edit;
				try {
					const next = await rewind(edit);
					unanswered.current = null;
					return next;
				} catch (error) {
					if (!isAnswerLost(error)) unanswered.current = null;
					throw error;
				}
			};

			try {
				const last = unanswered.current;
				const repeats = last?.message.id === message.id && last.text === text;
				if (last && !repeats) {
					// Otherwise its agent would work beside the new one.
					await answer(last).then(closeSession, (error: unknown) => {
						if (isAnswerLost(error)) throw error;
					});
				}
				const next = await answer(
					last && repeats ? last : { message, text, commandId: mintId() },
				);
				unsent.current = null;
				if (onScreen.current) latest.current.onOpenSession(next);
				closeSession(sessionId);
				return { status: "sent" };
			} catch (error) {
				return { status: "failed", error };
			} finally {
				inFlight.current = false;
				setSending(false);
			}
		},
		[],
	);

	return { sending, draft, send };
}
