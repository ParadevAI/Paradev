import {
	deriveTimeline,
	promptCount,
	type SessionOutline,
	snapshotFromOutline,
} from "@superset/chat/core";
import type { Pane } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../../../types";

type ReadOutline = (sessionId: string) => Promise<SessionOutline | null>;

/** Where a chat stands. Null while it works, because its messages still change. */
export function copyMark(outline: SessionOutline | null): string | null {
	const newest = outline?.items.at(-1);
	if (!newest || outline?.session?.status !== "idle") return null;
	return `${outline.items.length}:${newest.item.id}`;
}

function isUnasked(outline: SessionOutline | null): boolean {
	const copied = outline?.session?.sideChat?.copiedPrompts;
	if (!outline || copied === undefined) return false;
	return promptCount(deriveTimeline(snapshotFromOutline(outline))) === copied;
}

/** The newest side chat of a chat, when it has no question yet and would copy the same messages again. */
export async function unaskedSideChat(
	panes: readonly Pane<PaneViewerData>[],
	source: { sessionId: string; mark: string },
	readOutline: ReadOutline,
): Promise<Pane<PaneViewerData> | null> {
	const newest = panes
		.filter(
			(pane) =>
				pane.kind === "chat-v3" &&
				(pane.data as ChatPaneData).copiedFrom?.sessionId === source.sessionId,
		)
		.sort(
			(a, b) =>
				((a.data as ChatPaneData).copiedFrom?.at ?? 0) -
				((b.data as ChatPaneData).copiedFrom?.at ?? 0),
		)
		.at(-1);
	if (!newest) return null;
	const data = newest.data as ChatPaneData;
	if (
		!data.sessionId ||
		data.copiedFrom?.mark !== source.mark ||
		data.chatModeId !== data.sideChat?.modeId ||
		data.pendingPrompt ||
		data.queuedPrompts?.length
	)
		return null;
	return isUnasked(await readOutline(data.sessionId)) ? newest : null;
}
