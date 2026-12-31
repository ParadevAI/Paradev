import { WORKSPACE_DEEP_LINK } from "@/lib/app-links";
import type { LinkKind } from "../linkMenuActions";

/**
 * The kinds of `linkMenuTarget` as native regexes: no flags, no lookbehind. The
 * longest pattern that matches wins, so any link that is nothing else is a file.
 */
export const LINK_KIND_PATTERNS: Record<LinkKind, string> = {
	web: `^(?:https?://|${WORKSPACE_DEEP_LINK.source}|[A-Za-z0-9.-]+\\.(?:com|org|net|io|dev|ai|app)(?:[/?#]|$))`,
	other: "^(?:(?!file:)[a-z]+:(?!\\d)|tel:|#)",
	file: ".",
};
