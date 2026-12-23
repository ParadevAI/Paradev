import type { ComponentType } from "react";
import type { MarkdownStyle } from "react-native-enriched-markdown";

export interface MessageMarkdownProps {
	markdown: string;
	markdownStyle: MarkdownStyle;
	/** Text still arriving fades in; finished text shows at once. */
	streaming?: boolean;
}

/** Markdown that may still be streaming in. */
export type MessageMarkdownComponent = ComponentType<MessageMarkdownProps>;
