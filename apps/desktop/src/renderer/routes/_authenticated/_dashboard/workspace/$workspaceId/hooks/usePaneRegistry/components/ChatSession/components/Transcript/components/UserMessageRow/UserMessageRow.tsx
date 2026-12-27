import { Trans, useLingui } from "@lingui/react/macro";
import {
	continuationKind,
	readBookkeeping,
	splitQuotedReplies,
	transcriptItemKey,
	userMessageText,
	withQuotedReplies,
} from "@superset/chat/core";
import type { AvailableCommand, UserMessage } from "@superset/chat/protocol";
import { AttachmentFileCard } from "@superset/chat-ui/AttachmentFileCard";
import { Message, MessageContent } from "@superset/ui/ai-elements/message";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@superset/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { ChevronRight, Pencil, PlayIcon, Zap } from "lucide-react";
import { useState } from "react";
import { useChatPaneActions } from "../../../../providers/ChatPaneActionsProvider";
import {
	attachmentDisplayName,
	parseAttachmentTags,
} from "../../../../utils/attachmentTags";
import {
	elementsAfter,
	type MessageSegment,
	splitByElements,
} from "../../../../utils/messageElements";
import { CopyButton } from "../../../CopyButton";
import { AttachmentImage } from "../AttachmentImage";
import { DetailScroll } from "../DetailScroll";
import { MessageTime } from "../MessageTime";
import { AttachmentPartImage } from "./components/AttachmentPartImage";
import { AutomationName } from "./components/AutomationName";
import { PastedTextBlock } from "./components/PastedTextBlock";
import { QuotedReplyBlock } from "./components/QuotedReplyBlock";
import { SendingCaption } from "./components/SendingCaption";
import { UserMessageEditor } from "./components/UserMessageEditor";
import { UserMessageText } from "./components/UserMessageText";
import { useFitsOneLine } from "./hooks/useFitsOneLine";
import { textElementsFromText } from "./utils/textElementsFromText";

function asMarkdownQuote(text: string): string {
	return text
		.split("\n")
		.map((line) => (line ? `> ${line}` : ">"))
		.join("\n");
}

function BookkeepingRow({ label }: { label: string }) {
	return (
		<div className="flex min-w-0 items-center py-1 font-sans text-foreground/50 text-sm">
			<span className="min-w-0 truncate first-letter:uppercase">{label}</span>
		</div>
	);
}

export function UserMessageRow({
	commands,
	harness,
	item,
	pending,
	sender,
}: {
	item: UserMessage;
	sender?: string | undefined;
	commands?: ReadonlyMap<string, AvailableCommand> | undefined;
	/** Which harness spelled this turn; its reader decides what is bookkeeping. */
	harness: string | undefined;
	pending?: boolean | undefined;
}) {
	const { t } = useLingui();
	const raw = userMessageText(item);
	const note = readBookkeeping(harness, raw);
	const { automation, text, attachments, pastedTexts, quotes } =
		parseAttachmentTags(raw);
	const automationPrefix = automation?.prefix ?? "";
	const prompt = raw.slice(automationPrefix.length);
	const elements = elementsAfter(
		item.content.find((part) => part.type === "text")?.elements,
		automationPrefix + prompt.slice(0, splitQuotedReplies(prompt).offset),
	);
	const segments: MessageSegment[] = splitByElements(
		text,
		elements?.length ? elements : textElementsFromText(text, commands),
	);
	const [textRef, oneLine] = useFitsOneLine();
	const { sessionId, editMessage, editableMessageIds } = useChatPaneActions();
	const [editing, setEditing] = useState(false);
	const continuation = continuationKind(item.content);
	if (continuation) {
		return (
			<div className="flex items-center gap-2 py-1 text-muted-foreground text-xs">
				<PlayIcon aria-hidden className="size-2.5 shrink-0 fill-current" />
				<span>
					{pending ? (
						<Trans>Continuing…</Trans>
					) : continuation === "after_update" ? (
						<Trans>Resumed after update</Trans>
					) : (
						<Trans>Resumed</Trans>
					)}
				</span>
				<span aria-hidden className="h-px min-w-6 flex-1 bg-border/50" />
				{!pending && item.startedAtMs > 0 && (
					<MessageTime atMs={item.startedAtMs} />
				)}
			</div>
		);
	}
	if (note && !pending) return <BookkeepingRow label={note.label} />;

	const images = attachments.filter((attachment) =>
		attachment.type.startsWith("image/"),
	);
	const parts = item.content.flatMap((content) =>
		content.type === "attachment" ? [content] : [],
	);
	const partKey = (part: (typeof parts)[number], index: number) =>
		part.fileId ?? part.attachmentId ?? `${part.name}-${index}`;
	const imageParts = parts.filter((part) => part.mimeType.startsWith("image/"));
	const files = [
		...attachments
			.filter((attachment) => !attachment.type.startsWith("image/"))
			.map((attachment) => ({
				key: attachment.path,
				name: attachmentDisplayName(attachment),
				mediaType: attachment.type,
			})),
		...parts
			.filter((part) => !part.mimeType.startsWith("image/"))
			.map((part, index) => ({
				key: partKey(part, index),
				name: part.name,
				mediaType: part.mimeType,
			})),
	];
	const copyable =
		(text.length > 0 || pastedTexts.length > 0 || quotes.length > 0) &&
		!pending;
	const copyText = [...quotes.map(asMarkdownQuote), text, ...pastedTexts]
		.filter(Boolean)
		.join("\n\n");
	const quoteBlocks = quotes.length > 0 && (
		<div className="ml-auto flex w-full flex-col items-end gap-1.5">
			{quotes.map((quote, index) => (
				<QuotedReplyBlock key={`${index}:${quote}`} text={quote} />
			))}
		</div>
	);
	const editable =
		copyable &&
		editMessage !== undefined &&
		editableMessageIds?.has(item.id) === true &&
		attachments.length === 0 &&
		pastedTexts.length === 0 &&
		files.length === 0 &&
		imageParts.length === 0;
	if (editing && editable) {
		return (
			<Message className="pt-1.5 pb-5 pl-10" from="user">
				{quoteBlocks}
				<UserMessageEditor
					initialText={text}
					onCancel={() => setEditing(false)}
					onSubmit={(edited) => {
						setEditing(false);
						editMessage(
							item.id,
							automationPrefix + withQuotedReplies(quotes, edited),
						);
					}}
				/>
			</Message>
		);
	}
	return (
		<Message
			className={cn("group/message pt-1.5 pl-10", copyable ? "pb-0" : "pb-5")}
			from="user"
		>
			{sender && (
				<span className="self-end font-sans text-foreground/45 text-xs">
					{sender}
				</span>
			)}
			{automation && (
				<Collapsible className="ml-auto w-full max-w-[min(100%,36rem)]">
					<CollapsibleTrigger className="group/trigger ml-auto flex max-w-full items-center gap-1.5 rounded py-1 font-sans text-foreground/50 text-sm transition-colors hover:text-foreground/80">
						<Zap className="size-3.5 shrink-0" />
						{automation.id && sessionId ? (
							<AutomationName id={automation.id} sessionId={sessionId} />
						) : (
							<Trans>Automation</Trans>
						)}
						<ChevronRight className="size-3 shrink-0 transition-transform group-data-[state=open]/trigger:rotate-90" />
					</CollapsibleTrigger>
					<CollapsibleContent className="mt-1 border-border/60 border-l pl-3">
						<DetailScroll contentKey={item.id} focusable>
							<pre className="whitespace-pre-wrap break-words font-mono text-muted-foreground text-xs select-text">
								{automationPrefix.trimEnd()}
							</pre>
						</DetailScroll>
					</CollapsibleContent>
				</Collapsible>
			)}
			{(images.length > 0 || imageParts.length > 0) && (
				<div className="ml-auto flex max-w-[min(100%,36rem)] flex-wrap justify-end gap-2">
					{images.map((image) => (
						<AttachmentImage
							key={image.path}
							owner={transcriptItemKey(item)}
							name={attachmentDisplayName(image)}
							path={image.path}
							type={image.type}
						/>
					))}
					{imageParts.map((part, index) => (
						<AttachmentPartImage key={partKey(part, index)} part={part} />
					))}
				</div>
			)}
			{files.length > 0 && (
				<div className="ml-auto flex max-w-[min(100%,36rem)] flex-wrap justify-end gap-2">
					{files.map((file) => (
						<AttachmentFileCard
							className="w-auto min-w-40 max-w-72"
							key={file.key}
							name={file.name}
							mediaType={file.mediaType}
						/>
					))}
				</div>
			)}
			{pastedTexts.length > 0 && (
				<div className="ml-auto flex w-full flex-col items-end gap-1.5">
					{pastedTexts.map((pasted, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: pastes have no identity beyond their order
						<PastedTextBlock key={index} text={pasted} />
					))}
				</div>
			)}
			{quoteBlocks}
			{text && (
				<MessageContent
					className={cn(
						"max-w-[min(100%,36rem)] font-sans group-[.is-user]:bg-foreground/10 group-[.is-user]:px-3 group-[.is-user]:py-2",
						oneLine
							? "group-[.is-user]:rounded-full"
							: "group-[.is-user]:rounded-xl",
						pending && "relative overflow-hidden",
					)}
				>
					{pending && (
						<span
							aria-hidden="true"
							className="pointer-events-none absolute inset-0 animate-block-fade [animation-delay:800ms] motion-reduce:hidden"
						>
							<span className="absolute inset-0 animate-shimmer-window bg-[linear-gradient(90deg,transparent_25%,color-mix(in_oklab,var(--color-foreground)_12%,transparent),transparent_75%)]" />
						</span>
					)}
					<div
						className="break-words text-sm"
						data-find-item={item.id}
						ref={textRef}
					>
						<UserMessageText commands={commands} segments={segments} />
					</div>
				</MessageContent>
			)}
			{copyable && (
				<div className="-mt-1.5 flex items-center justify-end gap-2 text-muted-foreground/60 opacity-0 transition-opacity focus-within:opacity-100 group-hover/message:opacity-100">
					<MessageTime atMs={item.startedAtMs} />
					<Tooltip>
						<TooltipTrigger asChild>
							<span>
								<CopyButton
									label={t({ message: "Copy message" })}
									text={copyText}
								/>
							</span>
						</TooltipTrigger>
						<TooltipContent>
							<Trans>Copy message</Trans>
						</TooltipContent>
					</Tooltip>
					{editable && (
						<Tooltip>
							<TooltipTrigger asChild>
								<button
									aria-label={t({ message: "Edit message" })}
									className="rounded p-1 text-muted-foreground/60 transition-colors hover:bg-secondary hover:text-foreground"
									onClick={() => setEditing(true)}
									type="button"
								>
									<Pencil className="size-3.5" />
								</button>
							</TooltipTrigger>
							<TooltipContent>
								<Trans>Edit message</Trans>
							</TooltipContent>
						</Tooltip>
					)}
				</div>
			)}
			{pending && <SendingCaption />}
		</Message>
	);
}
