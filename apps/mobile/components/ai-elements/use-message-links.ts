import { presentImage } from "@superset/composer";
import { useEffect, useRef, useState } from "react";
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

/** Fails to load, which shows the alt text. The path as written would be looked up on the phone's own disk. */
const NO_IMAGE = { uri: "data:," };

/** The link and image behaviour of a reply, the same for every platform's renderer. */
export function useMessageLinks({
	onLinkLongPress,
}: {
	onLinkLongPress?: () => void;
}): { key: number; props: LinkProps } {
	const workspace = useMessageWorkspace();
	const hostStatus = workspace?.hostStatus;
	const openLink = useOpenLink({
		workspaceId: workspace?.workspaceId,
		repo: workspace?.repo ?? null,
		inSheet: workspace?.inSheet,
	});

	// The renderer asks for each image once, and a new key makes it ask again.
	// Only a reply with an image that did not load asks again when the host changes.
	const [key, setKey] = useState(0);
	const missedImage = useRef(false);
	const askedOf = useRef(hostStatus);
	useEffect(() => {
		if (askedOf.current === hostStatus) return;
		askedOf.current = hostStatus;
		if (!missedImage.current) return;
		missedImage.current = false;
		setKey((value) => value + 1);
	}, [hostStatus]);

	return {
		key,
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
					workspace?.loadImage(url).then(
						(uri) => {
							if (workspace.isFocused()) void presentImage(uri);
						},
						() => void openMessageLink(url, { workspace, openLink }),
					);
			},
			resolveImageSource: ({ url }) => {
				if (isRemoteUrl(url)) return undefined;
				if (!workspace) return NO_IMAGE;
				if (hostStatus === "ready")
					return workspace.loadImage(url).then(
						(uri) => ({ uri }),
						() => {
							missedImage.current = true;
							return NO_IMAGE;
						},
					);
				missedImage.current = true;
				// An empty uri is a placeholder.
				return hostStatus === "pending" ? { uri: "" } : NO_IMAGE;
			},
		},
	};
}
