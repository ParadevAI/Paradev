import { useLingui } from "@lingui/react/macro";
import { ChatMarkdown } from "@superset/chat-ui/ChatMarkdown";
import { Textarea } from "@superset/ui/textarea";
import { AppLinkChip } from "../../../AppLinkChip";
import { useTextDraft } from "../../hooks/useTextDraft";

const MARKDOWN_COMPONENTS = { a: AppLinkChip };

interface TaskDescriptionProps {
	value: string;
	onSave: (markdown: string) => void;
}

/** The task's description: read as markdown, and edited as its source on a click. */
export function TaskDescription({ value, onSave }: TaskDescriptionProps) {
	const { t } = useLingui();
	const { draft, change, finish } = useTextDraft((text) => {
		if (text !== value) onSave(text);
	});
	if (draft === null) {
		return (
			// biome-ignore lint/a11y/useSemanticElements: the description holds links and block markdown
			<div
				role="button"
				tabIndex={0}
				onClick={(event) => {
					if (!(event.target as HTMLElement).closest("a")) change(value);
				}}
				onKeyDown={(event) => {
					if (event.target === event.currentTarget && event.key === "Enter") {
						event.preventDefault();
						change(value);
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
			onChange={(event) => change(event.target.value)}
			onBlur={finish}
			onKeyDown={(event) => {
				if (event.key === "Escape") change(null);
			}}
			className="min-h-32 text-sm"
		/>
	);
}
