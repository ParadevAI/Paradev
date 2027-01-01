import type { LinkContextMenuItem } from "react-native-enriched-markdown";
import { LINK_KIND_PATTERNS } from "./utils/linkKindPatterns";
import { type LinkKind, linkMenuActions } from "./utils/linkMenuActions";

/** The native iOS menu of a held link. iOS times it, so a slow tap still opens the link. */
export function linkContextMenuItems(): Record<string, LinkContextMenuItem[]> {
	const items = (kind: LinkKind) =>
		linkMenuActions(kind).map(({ text, icon, run }) => ({
			text,
			icon,
			onPress: ({ url }: { url: string }) => run(url),
		}));
	return {
		[LINK_KIND_PATTERNS.web]: items("web"),
		[LINK_KIND_PATTERNS.other]: items("other"),
		[LINK_KIND_PATTERNS.file]: items("file"),
	};
}
