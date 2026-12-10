import { useLingui } from "@lingui/react/macro";
import { ChatMarkdown } from "@superset/chat-ui/ChatMarkdown";
import { Textarea } from "@superset/ui/textarea";
import { useState } from "react";
import { AppLinkChip } from "../../../AppLinkChip";

const MARKDOWN_COMPONENTS = { a: AppLinkChip };

interface TaskDescriptionProps {
	value: string;
	onSave: (markdown: string) => void;
}

/** The task's description: read as markdown, and edited as its source on a click. */
export function TaskDescription({ value, onSave }: TaskDescriptionProps) {
	const { t } = useLingui();
	const [draft, setDraft] = useState<string | null>(null);
	if (draft === null) {
		return (
			// biome-ignore lint/a11y/useSemanticElements: the description holds links and block markdown
			<div
				role="button"
				tabIndex={0}
				onClick={(event) => {
					if (!(event.target as HTMLElement).closest("a")) setDraft(value);
				}}
				onKeyDown={(event) => {
					if (event.target === event.currentTarget && event.key === "Enter") {
						event.preventDefault();
						setDraft(value);
					}
				}}
				className="block w-full cursor-text rounded-md text-left text-sm [&_p]:my-1 [&_p]:whitespace-pre-line"
			>
				{value ? (
					<ChatMarkdown components={MARKDOWN_COMPONENTS}>{value}</ChatMarkdown>
				) : (
					<span className="text-muted-foreground">
						{t({ message: "Add a description…" })}
					</span>
				)}
			</div>
		);
	}
	return (
		<Textarea
			autoFocus
			value={draft}
			onChange={(event) => setDraft(event.target.value)}
			onBlur={() => {
				if (draft !== value) onSave(draft);
				setDraft(null);
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") setDraft(null);
			}}
			className="min-h-32 text-sm"
		/>
	);
}
