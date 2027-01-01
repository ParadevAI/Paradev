import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { countLines, firstLine, userMessageText } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { CornerDownRight, Paperclip, Trash2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import {
	attachmentDisplayName,
	parseAttachmentTags,
} from "../../../../utils/attachmentTags";
import {
	PromptPreview,
	type PromptPreviewHandle,
} from "./components/PromptPreview";
import { RowAction } from "./components/RowAction";
import { RowMoreMenu } from "./components/RowMoreMenu";

export function QueuedPromptRow({
	rowKey,
	tabbable,
	prompt,
	actionable,
	editing,
	onEdit,
	onEditEnd,
	onRemove,
	onSteer,
}: {
	rowKey: string;
	tabbable: boolean;
	prompt: UserMessage;
	actionable: boolean;
	editing: boolean;
	onEdit: () => void;
	onEditEnd: (text: string | null) => void;
	onRemove: (id: string) => void;
	onSteer?: ((id: string) => void) | undefined;
}) {
	const { t } = useLingui();
	const labelId = useId();
	const filesId = useId();
	const rowRef = useRef<HTMLDivElement>(null);
	const finishedRef = useRef(false);
	const previewRef = useRef<PromptPreviewHandle>(null);
	const removeRef = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (editing) finishedRef.current = false;
	}, [editing]);
	const { text, attachments, pastedTexts, quotes } = parseAttachmentTags(
		userMessageText(prompt),
	);
	const attachmentNames = [
		...attachments.map(attachmentDisplayName),
		...prompt.content.flatMap((content) =>
			content.type === "attachment" ? [content.name] : [],
		),
	];
	const label =
		text ||
		firstLine(pastedTexts[0] ?? quotes[0] ?? "") ||
		attachmentNames.join(", ");
	const count = attachmentNames.length;
	const files =
		count > 0
			? t({ message: plural(count, { one: "# file", other: "# files" }) })
			: "";
	const lines = pastedTexts.reduce(
		(sum, pasted) => sum + countLines(pasted),
		0,
	);
	const finishEdit = (next: string | null) => {
		if (!editing || finishedRef.current) return;
		finishedRef.current = true;
		const trimmed = next?.trim() ?? "";
		onEditEnd(
			next !== null && trimmed !== "" && trimmed !== text ? next : null,
		);
	};

	return (
		<div
			aria-describedby={files ? filesId : undefined}
			aria-labelledby={labelId}
			aria-selected={tabbable}
			className="ph-mask @container flex min-h-7 items-center gap-2 rounded-md pr-1 pl-2 text-sm transition-colors focus-within:bg-muted hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
			data-drawer-stop={rowKey}
			onBlur={(event) => {
				const next = event.relatedTarget;
				if (next instanceof Node && !event.currentTarget.contains(next))
					previewRef.current?.close();
			}}
			onKeyDown={(event) => {
				if (event.key !== " " || event.target !== event.currentTarget) return;
				if (!previewRef.current) return;
				event.preventDefault();
				previewRef.current.toggle();
			}}
			ref={rowRef}
			role="option"
			tabIndex={tabbable ? 0 : -1}
		>
			{editing ? (
				<textarea
					aria-label={t({ message: "Edit queued message" })}
					// biome-ignore lint/a11y/noAutofocus: the user just asked to edit this row
					autoFocus
					className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent py-1 text-foreground outline-none"
					defaultValue={text}
					onBlur={(event) => finishEdit(event.currentTarget.value)}
					onFocus={(event) => {
						const end = event.currentTarget.value.length;
						event.currentTarget.setSelectionRange(end, end);
					}}
					onKeyDown={(event) => {
						event.stopPropagation();
						if (event.key === "Enter" && !event.shiftKey) {
							event.preventDefault();
							finishEdit(event.currentTarget.value);
							rowRef.current?.focus();
						} else if (event.key === "Escape") {
							event.preventDefault();
							finishEdit(null);
							rowRef.current?.focus();
						}
					}}
					rows={1}
				/>
			) : text ? (
				<PromptPreview ref={previewRef} rowRef={rowRef} text={text}>
					<span id={labelId}>{label}</span>
				</PromptPreview>
			) : (
				<span className="min-w-0 flex-1 truncate" data-prompt-text id={labelId}>
					{label}
				</span>
			)}
			{count > 0 && !editing && (
				<span
					aria-hidden
					className="flex shrink-0 items-center gap-0.5 text-muted-foreground/70 text-xs tabular-nums @max-[12rem]:hidden"
					data-attachment-count
					title={files}
				>
					<Paperclip className="size-3" />
					{count}
				</span>
			)}
			{files && (
				<span hidden id={filesId}>
					{files}
				</span>
			)}
			{lines > 0 && !editing && (
				<span className="hidden shrink-0 text-muted-foreground/70 text-xs tabular-nums @xs:inline">
					{t({ message: plural(lines, { one: "# line", other: "# lines" }) })}
				</span>
			)}
			{actionable && !editing && (
				<div
					className="flex shrink-0 items-center gap-0.5 @max-[10.5rem]:-ml-1.5 @max-[10.5rem]:gap-0"
					data-row-actions
				>
					{onSteer && (
						<RowAction
							icon={CornerDownRight}
							label={t({ message: "Steer" })}
							onClick={() => onSteer(prompt.id)}
							showLabel
							tabbable={tabbable}
							tooltip={t({ message: "Stop the agent and send this now" })}
						/>
					)}
					<RowAction
						className="@max-[10.5rem]:hidden"
						icon={Trash2}
						label={t({ message: "Remove queued message" })}
						onClick={() => onRemove(prompt.id)}
						ref={removeRef}
						tabbable={tabbable}
						tooltip={t({ message: "Remove" })}
					/>
					<RowMoreMenu
						onEdit={onEdit}
						onRemove={() => onRemove(prompt.id)}
						removeFolded={() => removeRef.current?.checkVisibility() === false}
						tabbable={tabbable}
					/>
				</div>
			)}
		</div>
	);
}
