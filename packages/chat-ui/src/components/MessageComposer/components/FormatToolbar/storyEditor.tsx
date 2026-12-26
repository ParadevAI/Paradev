import { CodeNode } from "@lexical/code";
import { LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { QuoteNode } from "@lexical/rich-text";
import { $createParagraphNode, $createTextNode, $getRoot } from "lexical";
import type { ReactNode } from "react";
import { COMPOSER_THEME } from "../../../PromptInput/theme";

/** A bare rich-text editor with one paragraph, for the toolbar stories to act on. */
export function StoryEditor({
	children,
	label,
	text,
}: {
	children: ReactNode;
	label: string;
	text: string;
}) {
	return (
		<LexicalComposer
			initialConfig={{
				namespace: "format-toolbar-story",
				nodes: [ListNode, ListItemNode, QuoteNode, CodeNode, LinkNode],
				theme: COMPOSER_THEME,
				editorState: () => {
					const paragraph = $createParagraphNode();
					paragraph.append($createTextNode(text));
					$getRoot().append(paragraph);
				},
				onError: (error: Error) => {
					throw error;
				},
			}}
		>
			<div className="rounded-xl border border-border bg-background text-foreground">
				{children}
				<RichTextPlugin
					contentEditable={
						<ContentEditable
							aria-label={label}
							className="min-h-16 px-3 py-2 text-sm outline-none"
						/>
					}
					ErrorBoundary={LexicalErrorBoundary}
				/>
				<ListPlugin />
				<LinkPlugin />
			</div>
		</LexicalComposer>
	);
}
