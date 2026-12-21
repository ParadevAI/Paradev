import { ChatTable } from "@superset/chat-ui/ChatMarkdown";
import { env } from "renderer/env.renderer";
import { SLIDE_FOLLOWER_CLASSNAME } from "renderer/routes/_authenticated/_dashboard/components/SidebarSlide";
import type { StreamdownProps } from "streamdown";
import { ChatCodeBlock } from "./components/ChatCodeBlock";
import { ChatImage } from "./components/ChatImage";
import { ChatInlineCode } from "./components/ChatInlineCode";
import { ChatLink } from "./components/ChatLink";
import {
	remarkLocalPathLinks,
	WORKSPACE_IMAGE_TAG,
} from "./utils/remarkLocalPathLinks";
import { remarkWorkspaceDeepLinks } from "./utils/remarkWorkspaceDeepLinks";

/** The transcript and the composer share one column so their edges line up. */
export const CHAT_GUTTER_CLASSNAME = "@container px-6";
/** The same gutter for a scroller, less the space it reserves for scrollbars. */
export const CHAT_SCROLLER_GUTTER_CLASSNAME =
	"@container overflow-x-hidden px-[max(0px,calc(1.5rem-var(--scrollbar-gutter,0px)))]";
export const CHAT_COLUMN_CLASSNAME = `${SLIDE_FOLLOWER_CLASSNAME} [--slide-follower-width:48rem]`;

const components = {
	code: ChatCodeBlock,
	inlineCode: ChatInlineCode,
	a: ChatLink,
	[WORKSPACE_IMAGE_TAG]: ChatImage,
	table: ChatTable,
};

const remarkPlugins: NonNullable<StreamdownProps["remarkPlugins"]> = [
	[remarkWorkspaceDeepLinks, { webUrl: env.NEXT_PUBLIC_WEB_URL }],
	remarkLocalPathLinks,
];

export const CHAT_MARKDOWN = {
	components,
	remarkPlugins,
	allowedTags: { [WORKSPACE_IMAGE_TAG]: ["source", "alt", "title"] },
};
