import { Trans, useLingui } from "@lingui/react/macro";
import type {
	ComposerDraft,
	ComposerMentionProvider,
	PromptInputCommand,
	PromptInputHandle,
} from "@superset/chat-ui/PromptInput";
import { draftText } from "@superset/chat-ui/PromptInput";
import {
	type MentionCandidate,
	mentionToken,
	splitMentions,
} from "@superset/chats-core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuPencil, LuReply, LuSquareCheck, LuX } from "react-icons/lu";
import { PersonFace } from "renderer/routes/_authenticated/_dashboard/chats/components/PersonFace";
import { FaceAvatar } from "renderer/routes/_authenticated/_dashboard/components/FaceAvatar";
import { AgentComposer } from "renderer/routes/_authenticated/components/AgentComposer";
import { useChatGitHubProviders } from "../../../hooks/useChatGitHubProviders";
import { chatDraft, keepChatDraft } from "../../../utils/chatDrafts";

const MENTION_PRIORITY = -1;

const chipFor = (candidate: MentionCandidate) => ({
	label: candidate.label,
	serialized: mentionToken(candidate),
});

/** A sent message as a draft: its words, with each mention as the chip it was picked as. */
function draftOf(text: string, candidates: MentionCandidate[]): ComposerDraft {
	return {
		attachments: [],
		segments: splitMentions(text).map((segment) => {
			if (segment.type === "text") return segment;
			const candidate = candidates.find(
				(entry) => entry.kind === segment.kind && entry.id === segment.id,
			);
			return candidate
				? { type: "chip", chip: chipFor(candidate) }
				: { type: "text", text: mentionToken(segment) };
		}),
	};
}

interface ChatComposerProps {
	/** The chat, whose unsent words are kept while it is not on screen. */
	chatId: string;
	placeholder: string;
	/** Who an @ can name in this chat. */
	candidates: MentionCandidate[];
	/** The message the next send answers. */
	replyingTo: { name: string; text: string } | null;
	/** The viewer's own message whose words the composer holds. */
	editing: { text: string } | null;
	onCancel: () => void;
	/** Each file goes as its own message; the text is the first one's caption. */
	onSend: (text: string, files: File[]) => void;
	/** The draft's words after each edit, for telling the chat someone is typing. */
	onTextChange: (text: string) => void;
	/** Up in an empty composer: edit the last message you sent. */
	onEditLast: () => void;
	onNewTask: () => void;
}

/** The app's composer, in a chat: @ names its people and Devs, and a strip says what a send answers or changes. */
export function ChatComposer({
	chatId,
	placeholder,
	candidates,
	replyingTo,
	editing,
	onCancel,
	onSend,
	onTextChange,
	onEditLast,
	onNewTask,
}: ChatComposerProps) {
	const { t } = useLingui();
	const composer = useRef<PromptInputHandle>(null);
	const candidatesRef = useRef(candidates);
	candidatesRef.current = candidates;

	// The composer has no way to empty itself, so dropping an edit mounts a new one.
	const [draftEpoch, setDraftEpoch] = useState(0);
	const editingText = editing?.text;
	const wasEditing = useRef(false);
	useEffect(() => {
		if (editingText !== undefined) {
			wasEditing.current = true;
			composer.current?.restoreDraft(
				draftOf(editingText, candidatesRef.current),
			);
		} else if (wasEditing.current) {
			// The edit ended some other way (a reply began, it was sent): its words must not stay to be sent as new.
			wasEditing.current = false;
			setDraftEpoch((epoch) => epoch + 1);
		}
		composer.current?.focus();
	}, [editingText]);

	const isEditing = editing !== null;
	const isEditingRef = useRef(isEditing);
	isEditingRef.current = isEditing;
	// Read before the composer mounts: it reports its empty start, which would clear what was kept.
	const [kept] = useState(() => chatDraft(chatId));
	useEffect(() => {
		if (kept && !isEditingRef.current) composer.current?.restoreDraft(kept);
	}, [kept]);

	const githubProviders = useChatGitHubProviders();
	const newTaskRef = useRef(onNewTask);
	newTaskRef.current = onNewTask;
	// The composer takes focus back after a menu pick, which would close a dialog opened in the same tick.
	const openNewTask = useCallback(() => {
		setTimeout(() => newTaskRef.current(), 0);
	}, []);
	const newTaskTitle = t({ message: "New task" });
	const newTaskHint = t({ message: "Add a task to this chat" });
	const actionsTitle = t({ message: "Actions" });
	const commands = useMemo<PromptInputCommand[]>(
		() => [
			{
				id: "new-task",
				title: newTaskTitle,
				description: newTaskHint,
				icon: <LuSquareCheck className="size-4" />,
				searchAliases: ["task", "todo"],
				onSelect: () => openNewTask(),
			},
		],
		[newTaskTitle, newTaskHint, openNewTask],
	);
	const title = t({ message: "People and Devs" });
	const candidatesKey = candidates
		.map((candidate) => `${candidate.kind}:${candidate.id}:${candidate.label}`)
		.join("|");
	// biome-ignore lint/correctness/useExhaustiveDependencies: the composer loads a provider's list once, so a changed list needs a new provider
	const mentionProviders = useMemo<ComposerMentionProvider[]>(
		() => [
			{
				id: "chat-members",
				title,
				priority: MENTION_PRIORITY,
				source: {
					kind: "static",
					load: () =>
						candidatesRef.current.map((candidate) => ({
							id: `${candidate.kind}:${candidate.id}`,
							label: candidate.label,
							description: candidate.owner,
							keywords: [candidate.name],
							icon:
								candidate.kind === "dev" ? (
									<FaceAvatar seed={candidate.id} size={16} />
								) : (
									<PersonFace
										personId={candidate.id}
										name={candidate.name}
										size="xs"
									/>
								),
							select: (ctx) => ctx.insertChip(chipFor(candidate)),
						})),
				},
			},
			{
				id: "chat-actions",
				title: actionsTitle,
				priority: MENTION_PRIORITY - 1,
				source: {
					kind: "static",
					load: () => [
						{
							id: "new-task",
							label: newTaskTitle,
							description: newTaskHint,
							keywords: ["task", "todo"],
							icon: <LuSquareCheck className="size-4" />,
							select: () => openNewTask(),
						},
					],
				},
			},
		],
		[
			title,
			candidatesKey,
			actionsTitle,
			newTaskTitle,
			newTaskHint,
			openNewTask,
		],
	);

	const allProviders = useMemo(
		() => [...githubProviders, ...mentionProviders],
		[githubProviders, mentionProviders],
	);

	const cancel = () => {
		if (editing) setDraftEpoch((epoch) => epoch + 1);
		onCancel();
	};
	const strip = editing
		? { icon: LuPencil, label: <Trans>Editing message</Trans>, text: "" }
		: replyingTo
			? {
					icon: LuReply,
					label: <Trans>Replying to {replyingTo.name}</Trans>,
					text: replyingTo.text,
				}
			: null;

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: keys the editor left alone act on the strip
		<div
			onKeyDown={(event) => {
				if (event.defaultPrevented) return;
				if (event.key === "Escape" && strip) {
					event.preventDefault();
					cancel();
				} else if (
					event.key === "ArrowUp" &&
					!strip &&
					composer.current?.isEmpty()
				) {
					event.preventDefault();
					onEditLast();
				}
			}}
		>
			{strip && (
				<div className="mb-1.5 flex items-center gap-2 rounded-lg bg-fill-selected py-1.5 pr-1.5 pl-3.5 text-xs">
					<strip.icon className="size-3.5 shrink-0 text-highlight" />
					<span className="shrink-0 font-medium">{strip.label}</span>
					<span className="min-w-0 flex-1 truncate text-muted-foreground">
						{strip.text}
					</span>
					<button
						type="button"
						aria-label={t({ message: "Cancel" })}
						onClick={cancel}
						className="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground"
					>
						<LuX className="size-3.5" />
					</button>
				</div>
			)}
			<AgentComposer
				key={draftEpoch}
				ref={composer}
				layout="inline"
				placeholder={placeholder}
				mentionProviders={allProviders}
				commands={commands}
				autoFocus
				onDraftChange={(draft) => {
					const text = draftText(draft.segments);
					if (!isEditingRef.current) {
						keepChatDraft(chatId, text.trim() === "" ? null : draft);
					}
					onTextChange(text);
				}}
				onSubmit={(payload) => {
					const text = payload.text.trim();
					if (text === "" && payload.files.length === 0) return false;
					if (!isEditingRef.current) keepChatDraft(chatId, null);
					onSend(text, payload.files);
				}}
			/>
		</div>
	);
}
