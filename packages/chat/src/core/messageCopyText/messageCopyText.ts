import type { parseAttachmentTags } from "../attachmentTags/attachmentTags";

function asMarkdownQuote(text: string): string {
	return text
		.split("\n")
		.map((line) => (line ? `> ${line}` : ">"))
		.join("\n");
}

/** What Copy puts on the clipboard for a user message: its words, without our tags. */
export function messageCopyText({
	quotes,
	text,
	pastedTexts,
}: Pick<
	ReturnType<typeof parseAttachmentTags>,
	"quotes" | "text" | "pastedTexts"
>): string {
	return [...quotes.map(asMarkdownQuote), text, ...pastedTexts]
		.filter(Boolean)
		.join("\n\n");
}
