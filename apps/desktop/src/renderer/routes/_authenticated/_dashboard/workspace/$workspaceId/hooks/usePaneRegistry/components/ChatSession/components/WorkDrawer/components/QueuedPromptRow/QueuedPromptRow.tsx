import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { countLines, firstLine, userMessageText } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { ArrowUp, Paperclip, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import {
	attachmentDisplayName,
	parseAttachmentTags,
} from "../../../../utils/attachmentTags";
import { RowAction } from "./components/RowAction";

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
	onSteer: (id: string) => void;
}) {
	const { t } = useLingui();
	const rowRef = useRef<HTMLDivElement>(null);
	const finishedRef = useRef(false);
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
			aria-label={files ? `${label}, ${files}` : label}
			aria-selected={tabbable}
			className="group/row @container relative flex min-h-7 items-center gap-2 rounded-md px-2 text-sm transition-colors focus-within:bg-muted hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
			data-drawer-stop={rowKey}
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
			) : (
				<span className="min-w-0 flex-1 truncate" data-prompt-text>
					{label}
				</span>
			)}
			{count > 0 && !editing && (
				<span
					aria-hidden
					className="flex shrink-0 items-center gap-0.5 text-muted-foreground/70 text-xs tabular-nums"
					data-attachment-count
					title={files}
				>
					<Paperclip className="size-3" />
					{count}
				</span>
			)}
			{lines > 0 && !editing && (
				<span className="hidden shrink-0 text-muted-foreground/70 text-xs tabular-nums @xs:inline">
					{t({ message: plural(lines, { one: "# line", other: "# lines" }) })}
				</span>
			)}
			{actionable && !editing && (
				<div
					className="absolute inset-y-0.5 right-0.5 flex items-center gap-0.5 rounded-r bg-[linear-gradient(to_right,transparent,var(--muted)_1.25rem)] pr-1 pl-6 opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:opacity-100"
					data-row-actions
				>
					<RowAction
						icon={ArrowUp}
						label={t({ message: "Steer" })}
						onClick={() => onSteer(prompt.id)}
						tabbable={tabbable}
						tooltip={t({ message: "Stop the agent and send this now" })}
					/>
					<RowAction
						icon={Pencil}
						label={t({ message: "Edit" })}
						onClick={onEdit}
						tabbable={tabbable}
						tooltip={t({ message: "Edit" })}
					/>
					<RowAction
						icon={Trash2}
						label={t({ message: "Remove queued message" })}
						onClick={() => onRemove(prompt.id)}
						tabbable={tabbable}
						tooltip={t({ message: "Remove" })}
					/>
				</div>
			)}
		</div>
	);
}
