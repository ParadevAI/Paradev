import { presentImage } from "@superset/composer";
import type { EnrichedMarkdownTextProps } from "react-native-enriched-markdown";
import { useOpenLink } from "@/hooks/useOpenLink";
import { WORKSPACE_DEEP_LINK } from "@/lib/app-links";
import { INLINE_CODE_FILE_PATH, isRemoteUrl } from "@/lib/file-links";
import { showLinkMenu } from "@/lib/link-menu";
import { useMessageWorkspace } from "./message-workspace";
import { openMessageLink } from "./open-message-link";

type LinkProps = Pick<
	EnrichedMarkdownTextProps,
	| "linkRecognition"
	| "onImagePress"
	| "onLinkLongPress"
	| "onLinkPress"
	| "resolveImageSource"
>;

const LINKS = { text: WORKSPACE_DEEP_LINK };
const WORKSPACE_LINKS = { ...LINKS, inlineCode: INLINE_CODE_FILE_PATH };

/** The link and image behaviour of a reply, the same for every platform's renderer. */
export function useMessageLinks({
	markdown,
	onLinkLongPress,
}: {
	markdown: string;
	onLinkLongPress?: () => void;
}): { key: string; props: LinkProps } {
	const workspace = useMessageWorkspace();
	const loadImage = workspace?.loadImage ?? null;
	const openLink = useOpenLink({
		workspaceId: workspace?.workspaceId,
		repo: workspace?.repo ?? null,
		inSheet: workspace?.inSheet,
	});

	return {
		// The renderer asks for each image once, so a new key asks again when the host answers.
		key: workspace && !loadImage && markdown.includes("![") ? "waiting" : "",
		props: {
			linkRecognition: workspace ? WORKSPACE_LINKS : LINKS,
			onLinkPress: ({ url }) =>
				void openMessageLink(url, { workspace, openLink }),
			onLinkLongPress: ({ url }) => {
				onLinkLongPress?.();
				showLinkMenu(url);
			},
			onImagePress: ({ url }) => {
				if (isRemoteUrl(url)) void presentImage(url);
				else
					loadImage?.(url).then(
						(uri) => {
							if (workspace?.isFocused()) void presentImage(uri);
						},
						() => void openMessageLink(url, { workspace, openLink }),
					);
			},
			resolveImageSource: ({ url }) => {
				if (isRemoteUrl(url)) return undefined;
				if (!loadImage) return { uri: "" };
				// An empty uri waits for ever; the path as written fails and shows its alt text.
				return loadImage(url).then(
					(uri) => ({ uri }),
					() => undefined,
				);
			},
		},
	};
}
