import { EnrichedMarkdownText } from "react-native-enriched-markdown";
import type { MessageMarkdownComponent } from "./message-markdown.types";
import { useMessageLinks } from "./use-message-links";

export const MessageMarkdown: MessageMarkdownComponent = ({
	markdown,
	markdownStyle,
	onLinkLongPress,
}) => {
	const links = useMessageLinks({ markdown, onLinkLongPress });
	return (
		<EnrichedMarkdownText
			key={links.key}
			markdown={markdown}
			markdownStyle={markdownStyle}
			{...links.props}
		/>
	);
};
