import { useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	lastEditableMessage,
	type Message,
	messageCopyText,
	messagesOf,
} from "@superset/chats-core";
import {
	isTaskCommand,
	olderMessagesOf,
	type ThreadTalk,
} from "@superset/chats-sync";
import { toast } from "@superset/ui/sonner";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import { useChats } from "../../../hooks/useChats";
import type { MessageActions } from "../../components/MessageItem";
import { useFileSender } from "../useFileSender";
import { useMessageJump } from "../useMessageJump";

const NO_OLDER_MESSAGES = { hasMore: false, loading: false };
const NOBODY: readonly string[] = [];
const noSubscription = () => () => {};

interface UseConversationOptions {
	/** The chat's state, or a thread's view of it. */
	state: ChatState | null;
	chatId: string;
	talk: ThreadTalk | undefined;
	/** Where a message opens what it is about. */
	open: Pick<MessageActions, "details" | "openTask" | "openTrigger">;
	/** Sends words in place of `talk`, where there is no thread to write in yet. */
	sendText?: (text: string) => void;
	/** Files need a thread that is there: until then, only words, or files with words, go. */
	filesNeed?: "nothing" | "words" | "thread";
	isThread?: boolean;
}

/** What a person does in one conversation: write, reply, edit, jump to a message, and act on one. */
export function useConversation({
	state,
	chatId,
	talk,
	open,
	sendText,
	filesNeed = "nothing",
	isThread = false,
}: UseConversationOptions) {
	const { t } = useLingui();
	const live = useChats()?.live;
	const { copyToClipboard } = useCopyToClipboard();
	const [replyTo, setReplyTo] = useState<Message | null>(null);
	const [editing, setEditing] = useState<Message | null>(null);
	const stateRef = useRef(state);
	stateRef.current = state;

	const typists = useSyncExternalStore(
		talk?.typing.watch.subscribe ?? noSubscription,
		() => talk?.typing.watch.typists(chatId) ?? NOBODY,
	);
	useEffect(() => () => talk?.typing.reporter.stopped(chatId), [talk, chatId]);

	const messages = useMemo(
		() => (state ? messagesOf(state, chatId) : []),
		[state, chatId],
	);
	const loadOlder = useCallback(() => void talk?.loadOlder(), [talk]);
	const { highlight, jumpTo } = useMessageJump({
		messages,
		older: state ? olderMessagesOf(state, chatId) : NO_OLDER_MESSAGES,
		onLoadOlder: loadOlder,
		onMissing: useCallback(
			() => toast.error(t({ message: "Couldn't find the message" })),
			[t],
		),
	});

	const { details, openTask, openTrigger } = open;
	const actions = useMemo<MessageActions>(
		() => ({
			reply: (message) => {
				setEditing(null);
				setReplyTo(message);
			},
			edit: (message) => {
				setReplyTo(null);
				setEditing(message);
			},
			copy: (message) => {
				const current = stateRef.current;
				void copyToClipboard(
					current ? messageCopyText(current, message) : message.text,
				);
			},
			remove: (message) =>
				talk?.dispatch({ type: "delete-message", messageId: message.id }),
			answerQuestion: (questionId, answer, typed) =>
				talk?.dispatch({ type: "answer-question", questionId, answer, typed }),
			answerForm: (questionId, answers) =>
				talk?.dispatch({ type: "answer-form", questionId, answers }),
			details,
			openTask,
			toggleTask: (taskId) => talk?.dispatch({ type: "toggle-task", taskId }),
			openTrigger,
			retry: (message) =>
				message.file
					? talk?.files.retry(message.id)
					: talk?.dispatch({ type: "retry-send", messageId: message.id }),
			discard: (message) =>
				message.file
					? talk?.files.discard(message.id)
					: talk?.dispatch({ type: "discard-send", messageId: message.id }),
			jumpTo,
			fileLink: async (fileId) => {
				if (!live) throw new Error("Chats are not loaded");
				return (await live.fileLink(fileId)).url;
			},
			openFile: (file) => {
				void live
					?.fileLink(file.id)
					.then((link) => electronTrpcClient.external.openUrl.mutate(link.url))
					.catch(() => toast.error(t({ message: "Couldn't open the file" })));
			},
		}),
		[talk, live, copyToClipboard, jumpTo, details, openTask, openTrigger, t],
	);

	const sendFiles = useFileSender(chatId, talk?.files);
	const stop = () => {
		setReplyTo(null);
		setEditing(null);
	};
	const sendWords = (text: string) => {
		if (sendText) return sendText(text);
		if (isThread && isTaskCommand(text))
			toast(t({ message: "Your task goes to the main chat" }));
		talk?.dispatch({ type: "send", chatId, text, replyToId: replyTo?.id });
	};

	return {
		messages,
		highlight,
		jumpTo,
		actions,
		loadOlder,
		typists,
		replyTo,
		editing,
		stop,
		editLast: () => {
			const last = state && lastEditableMessage(state, chatId);
			if (last) setEditing(last);
		},
		typed: (text: string) => talk?.typing.reporter.changed(chatId, text),
		/** False when nothing went, so that the words stay in the box. */
		send: (text: string, files: File[]): boolean => {
			if (
				files.length > 0 &&
				(filesNeed === "thread" ||
					(filesNeed === "words" && (!text || isTaskCommand(text))))
			) {
				toast.error(t({ message: "Send a message first, then add the files" }));
				return false;
			}
			talk?.typing.reporter.stopped(chatId);
			if (files.length > 0 && filesNeed === "words") {
				sendWords(text);
				sendFiles("", files);
			} else if (files.length > 0) {
				sendFiles(text, files);
			} else if (editing) {
				talk?.dispatch({ type: "edit-message", messageId: editing.id, text });
			} else {
				sendWords(text);
			}
			stop();
			return true;
		},
	};
}

export type ConversationControls = ReturnType<typeof useConversation>;
