import { PostHogMaskView } from "posthog-react-native";
import { StreamdownText } from "react-native-streamdown";
import { useOpenLink } from "@/hooks/useOpenLink";
import type { MessageMarkdownComponent } from "./message-markdown.types";

export const MessageMarkdown: MessageMarkdownComponent = ({
	markdown,
	markdownStyle,
}) => {
	const openLink = useOpenLink();

	return (
		<PostHogMaskView>
			<StreamdownText
				flavor="github"
				markdown={markdown}
				markdownStyle={markdownStyle}
				onLinkPress={({ url }) => openLink(url)}
			/>
		</PostHogMaskView>
	);
};
