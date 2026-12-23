import { useLingui } from "@lingui/react/macro";
import {
	type Chat,
	type ChatState,
	chatDevs,
	mentionCandidates,
	renderMentions,
	typingLabel,
} from "@superset/chats-core";
import {
	chatFailures,
	chatTurns,
	EMPTY_LIVE,
	type LiveTurns,
} from "@superset/chats-sync";
import type { ReactNode, RefObject } from "react";
import { useChats } from "../../../hooks/useChats";
import type { ConversationControls } from "../../hooks/useConversation";
import { ChatComposer } from "../ChatComposer";
import { ChatThread } from "../ChatThread";

/** Where a conversation shows: whether its message box takes the keyboard when it opens, and the key that focuses it. */
export interface ConversationFrame {
	autoFocus?: boolean;
	takesFocusKey?: boolean;
}

interface ConversationProps extends ConversationFrame {
	/** The chat's state, or a thread's view of it. */
	state: ChatState;
	chat: Chat;
	controls: ConversationControls;
	/** The turns of this conversation. */
	turns: LiveTurns | undefined;
	now: Date;
	/** Keeps the unsent words of this conversation apart from the others'. */
	draftKey: string;
	placeholder: string;
	/** Shown above everything, however much of the history is loaded. */
	top?: ReactNode;
	/** Shown above the oldest message once the whole history is loaded. */
	intro?: ReactNode;
	/** Keeps the reader's place while the conversation is not on screen: see `ChatThread`. */
	scrollPlace?: RefObject<number | null>;
	isThread?: boolean;
}

/** Messages, live steps and a message box: a chat's main conversation, or one of its threads. */
export function Conversation({
	state,
	chat,
	controls,
	turns = EMPTY_LIVE,
	now,
	draftKey,
	placeholder,
	top,
	intro = null,
	scrollPlace,
	isThread,
	autoFocus,
	takesFocusKey,
}: ConversationProps) {
	const { t } = useLingui();
	const chats = useChats();
	const { replyTo, editing, actions } = controls;
	const nameOf = (ref: { kind: "dev" | "user"; id: string }) =>
		(ref.kind === "dev"
			? state.devs[ref.id]?.name
			: state.members[ref.id]?.name) ?? "";
	const replyName = replyTo
		? ((replyTo.authorDevId
				? state.devs[replyTo.authorDevId]?.name
				: replyTo.authorId
					? state.members[replyTo.authorId]?.name
					: undefined) ?? t({ message: "Unknown" }))
		: "";
	const typing = typingLabel(state, chat.id, controls.typists);

	return (
		<>
			<ChatThread
				state={state}
				chatId={chat.id}
				isGroup={chat.kind === "group"}
				isThread={isThread}
				now={now}
				highlight={controls.highlight}
				actions={actions}
				onLoadOlder={controls.loadOlder}
				working={chatTurns(turns, chat.id, chatDevs(state, chat))}
				live={turns}
				failures={chatFailures(turns, chat.id)}
				showsWork={(devId) => chats?.showsWork(devId) ?? false}
				onLoadOlderWork={chats?.live.loadOlderWork}
				top={top}
				intro={intro}
				scrollPlace={scrollPlace}
			/>
			<div className="relative mx-auto w-full max-w-[720px] shrink-0 px-4 pb-4">
				{typing && (
					<div
						aria-live="polite"
						className="pointer-events-none absolute bottom-full left-6 mb-1 rounded-lg bg-popover px-1.5 py-0.5 text-xs text-muted-foreground shadow-sm"
					>
						{typing}
					</div>
				)}
				<ChatComposer
					draftKey={draftKey}
					placeholder={placeholder}
					candidates={mentionCandidates(state, chat)}
					autoFocus={autoFocus}
					takesFocusKey={takesFocusKey}
					replyingTo={
						replyTo
							? {
									name: replyName,
									text: renderMentions(replyTo.text, nameOf),
								}
							: null
					}
					editing={editing ? { text: editing.text } : null}
					onCancel={controls.stop}
					onTextChange={controls.typed}
					onSend={controls.send}
					onEditLast={controls.editLast}
				/>
			</div>
		</>
	);
}
