import {
	type EditAttempt,
	useMessageEditStore,
	without,
} from "../../../../../../stores/messageEditStore";

type EditResult =
	| { status: "sent"; nextSessionId: string }
	| { status: "running" | "busy" }
	| { status: "failed"; error: unknown };

/** Sends the open edit of a chat, one at a time. A failed edit stays open. */
export async function sendEdit({
	sessionId,
	running,
	rewind,
	closeSession,
	onEdited,
	isAnswerLost,
	mintId,
}: {
	sessionId: string;
	running: boolean;
	/** Resolves to the id of the chat that replaces this one. A repeated command id gives the same chat. */
	rewind: (attempt: EditAttempt) => Promise<string>;
	closeSession: (sessionId: string) => void;
	onEdited: (nextSessionId: string) => void;
	/** Whether the host may have done the work although no answer arrived. */
	isAnswerLost: (error: unknown) => boolean;
	mintId: () => string;
}): Promise<EditResult> {
	const store = useMessageEditStore;
	const { edits, sending, unanswered } = store.getState();
	const edit = edits[sessionId];
	if (!edit || sending[sessionId]) return { status: "busy" };
	if (running) return { status: "running" };
	store.setState({ sending: { ...sending, [sessionId]: true } });

	const answer = async (attempt: EditAttempt): Promise<string> => {
		const settle = () =>
			store.setState((state) => ({
				unanswered: without(state.unanswered, sessionId),
			}));
		store.setState((state) => ({
			unanswered: { ...state.unanswered, [sessionId]: attempt },
		}));
		try {
			const next = await rewind(attempt);
			settle();
			return next;
		} catch (error) {
			if (!isAnswerLost(error)) settle();
			throw error;
		}
	};

	try {
		const last = unanswered[sessionId];
		const repeats =
			last?.message.id === edit.message.id && last.text === edit.text;
		if (last && !repeats) {
			// Otherwise its agent would work beside the new one.
			await answer(last).then(closeSession, (error: unknown) => {
				if (isAnswerLost(error)) throw error;
			});
		}
		const nextSessionId = await answer(
			last && repeats ? last : { ...edit, commandId: mintId() },
		);
		store.setState((state) => ({ edits: without(state.edits, sessionId) }));
		onEdited(nextSessionId);
		closeSession(sessionId);
		return { status: "sent", nextSessionId };
	} catch (error) {
		return { status: "failed", error };
	} finally {
		store.setState((state) => ({
			sending: without(state.sending, sessionId),
		}));
	}
}
