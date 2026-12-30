import type { ComponentType } from "react";
import type { MarkdownStyle } from "react-native-enriched-markdown";

export interface MessageMarkdownProps {
	markdown: string;
	markdownStyle: MarkdownStyle;
	selectable?: boolean;
	/** Text still arriving fades in; finished text shows at once. */
	streaming?: boolean;
	/** Holding a link opened its menu, so the same touch must do nothing else. */
	onLinkLongPress?: () => void;
}

/** Markdown that may still be streaming in. */
export type MessageMarkdownComponent = ComponentType<MessageMarkdownProps>;
