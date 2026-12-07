import { ChatTable } from "@superset/chat-ui/ChatMarkdown";
import { env } from "renderer/env.renderer";
import { SLIDE_FOLLOWER_CLASSNAME } from "renderer/routes/_authenticated/_dashboard/components/SidebarSlide";
import type { StreamdownProps } from "streamdown";
import { ChatCodeBlock } from "./components/ChatCodeBlock";
import { ChatInlineCode } from "./components/ChatInlineCode";
import { ChatLink } from "./components/ChatLink";
import { remarkLocalPathLinks } from "./utils/remarkLocalPathLinks";
import { remarkWorkspaceDeepLinks } from "./utils/remarkWorkspaceDeepLinks";

/**
 * The transcript and the composer share one column so their edges line up.
 * The gutter is the container the column centers itself in.
 */
export const CHAT_GUTTER_CLASSNAME = "@container px-6";
/**
 * The same gutter for a scroller, less the space it reserves for scrollbars.
 * A column that glides past its edge must not give it a horizontal scrollbar.
 */
export const CHAT_SCROLLER_GUTTER_CLASSNAME =
	"@container overflow-x-hidden px-[max(0px,calc(1.5rem-var(--scrollbar-gutter,0px)))]";
export const CHAT_COLUMN_CLASSNAME = `${SLIDE_FOLLOWER_CLASSNAME} w-full max-w-3xl`;

export const CHAT_MARKDOWN_COMPONENTS = {
	code: ChatCodeBlock,
	inlineCode: ChatInlineCode,
	a: ChatLink,
	table: ChatTable,
};

export const CHAT_REMARK_PLUGINS: NonNullable<
	StreamdownProps["remarkPlugins"]
> = [
	[remarkWorkspaceDeepLinks, { webUrl: env.NEXT_PUBLIC_WEB_URL }],
	remarkLocalPathLinks,
];
