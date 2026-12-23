import { threadFromLink } from "@superset/chats-core";
import type { ComponentProps } from "react";
import { usePreview } from "../../../../providers/WorkspacePreviewProvider";
import { AppLinkChip } from "../../../AppLinkChip";
import { MENTION_HREF } from "../../utils/mentionMarkdown";
import { PageLinkChip } from "./components/PageLinkChip";
import { ThreadLinkChip } from "./components/ThreadLinkChip";
import { WorkspaceLinkChip } from "./components/WorkspaceLinkChip";
import { pageSlugFromLink } from "./utils/pageLink";
import { workspaceIdFromLink } from "./utils/workspaceLink";

/**
 * A link in a message. A mention reads as a pill and goes nowhere; a link to
 * a workspace or a page is a card that opens it beside the thread; one to a
 * thread opens the thread's tab; a bare link to a known app is a chip with its mark.
 */
export function MessageLink(props: ComponentProps<typeof AppLinkChip>) {
	const openThread = usePreview()?.openThread;
	if (props.href?.startsWith(MENTION_HREF)) {
		return (
			<span className="rounded-md bg-highlight/20 px-1 py-0.5 font-medium">
				{props.children}
			</span>
		);
	}
	const thread = openThread ? threadFromLink(props.href) : null;
	if (thread && openThread && props.href) {
		return (
			<ThreadLinkChip target={thread} href={props.href} onOpen={openThread}>
				{props.children}
			</ThreadLinkChip>
		);
	}
	const pageSlug = pageSlugFromLink(props.href);
	if (pageSlug && props.href) {
		return (
			<PageLinkChip slug={pageSlug} href={props.href}>
				{props.children}
			</PageLinkChip>
		);
	}
	const workspaceId = workspaceIdFromLink(props.href);
	if (!workspaceId || !props.href) return <AppLinkChip {...props} />;
	return (
		<WorkspaceLinkChip workspaceId={workspaceId} href={props.href}>
			{props.children}
		</WorkspaceLinkChip>
	);
}
