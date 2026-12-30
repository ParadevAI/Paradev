import { PostHogMaskView } from "posthog-react-native";
import { useEffect, useRef, useState } from "react";
import { EnrichedMarkdownText } from "react-native-enriched-markdown";
import { createWorkletRuntime, runOnRuntimeAsync } from "react-native-worklets";
import remend, { type RemendOptions } from "remend";
import type { MessageMarkdownComponent } from "./message-markdown.types";
import { useMessageLinks } from "./use-message-links";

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

const remendRuntime = createWorkletRuntime({ name: "message-remend" });

function closeMarkdown(markdown: string): string {
	"worklet";
	return remend(markdown, REMEND_OPTIONS);
}

function useClosedMarkdown(markdown: string, streaming: boolean): string {
	const [closed, setClosed] = useState(markdown);
	const mounted = useRef(true);
	const latest = useRef(markdown);
	const live = useRef(streaming);
	const running = useRef(false);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	useEffect(() => {
		latest.current = markdown;
		live.current = streaming;
		if (!streaming || running.current) return;
		const run = (text: string) => {
			running.current = true;
			const settle = (result: string) => {
				running.current = false;
				if (!mounted.current || !live.current) return;
				setClosed(result);
				if (latest.current !== text) run(latest.current);
			};
			runOnRuntimeAsync(remendRuntime, closeMarkdown, text).then(settle, () =>
				settle(text),
			);
		};
		run(markdown);
	}, [markdown, streaming]);
	return streaming ? closed : markdown;
}

export const MessageMarkdown: MessageMarkdownComponent = ({
	markdown,
	markdownStyle,
	selectable = true,
	streaming = false,
	onLinkLongPress,
}) => {
	const closed = useClosedMarkdown(markdown, streaming);
	const links = useMessageLinks({ onLinkLongPress });

	return (
		<PostHogMaskView>
			<EnrichedMarkdownText
				key={links.key}
				flavor="github"
				markdown={closed}
				markdownStyle={markdownStyle}
				selectable={selectable}
				streamingAnimation={streaming}
				{...links.props}
			/>
		</PostHogMaskView>
	);
};
