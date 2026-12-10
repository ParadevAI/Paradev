import { PostHogMaskView } from "posthog-react-native";
import { useMemo } from "react";
import { EnrichedMarkdownText } from "react-native-enriched-markdown";
import remend, { type RemendOptions } from "remend";
import { useOpenLink } from "@/hooks/useOpenLink";
import type { MessageMarkdownComponent } from "./message-markdown.types";

const REMEND_OPTIONS: RemendOptions = {
	bold: true,
	italic: true,
	boldItalic: true,
	strikethrough: true,
	links: true,
	linkMode: "text-only",
	images: true,
	inlineCode: true,
	katex: false,
	setextHeadings: true,
};

export const MessageMarkdown: MessageMarkdownComponent = ({
	markdown,
	markdownStyle,
}) => {
	const openLink = useOpenLink();
	// StreamdownText closes open markdown on a worklet and draws nothing until it answers, so a new reply showed empty.
	const closed = useMemo(() => remend(markdown, REMEND_OPTIONS), [markdown]);

	return (
		<PostHogMaskView>
			<EnrichedMarkdownText
				flavor="github"
				markdown={closed}
				markdownStyle={markdownStyle}
				onLinkPress={({ url }) => openLink(url)}
				selectable
				streamingAnimation
			/>
		</PostHogMaskView>
	);
};
