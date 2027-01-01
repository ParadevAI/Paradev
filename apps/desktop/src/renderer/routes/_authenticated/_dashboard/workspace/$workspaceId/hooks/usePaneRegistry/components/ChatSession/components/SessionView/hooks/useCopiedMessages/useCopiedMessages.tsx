import { copiedTurnCount, type TurnGroup } from "@superset/chat/core";
import type { SideChat } from "@superset/chat/protocol";
import { useEffect, useMemo, useState } from "react";
import { SideChatCopyRow } from "../../components/SideChatCopyRow";

/** Folds the messages a side chat copied behind one row, until the reader asks for them. */
export function useCopiedMessages({
	groups,
	sideChat,
	sending,
}: {
	groups: TurnGroup[];
	sideChat: SideChat | undefined;
	sending: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [readingCopied, setReadingCopied] = useState(false);
	useEffect(() => {
		if (sending) setReadingCopied(false);
	}, [sending]);

	const copiedPrompts = sideChat?.copiedPrompts;
	const shownGroups = useMemo(
		() =>
			copiedPrompts && !open
				? groups.slice(copiedTurnCount(groups, copiedPrompts))
				: groups,
		[groups, copiedPrompts, open],
	);
	return {
		groups: shownGroups,
		/** False while the reader is at the copied messages, so the scroller does not pull them to the newest row. */
		followNewest: !readingCopied,
		leadOpen: open,
		lead: copiedPrompts ? (
			<SideChatCopyRow
				expanded={open}
				onToggle={() => {
					setOpen(!open);
					setReadingCopied(!open);
				}}
				title={sideChat?.title}
			/>
		) : undefined,
	};
}
