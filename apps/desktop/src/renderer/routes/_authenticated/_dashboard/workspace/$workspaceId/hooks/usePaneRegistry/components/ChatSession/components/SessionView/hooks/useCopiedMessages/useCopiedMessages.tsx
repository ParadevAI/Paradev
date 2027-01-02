import type { TurnGroup } from "@superset/chat/core";
import { useMemo, useState } from "react";
import type { ChatPaneData } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import { copiedTurnCount } from "../../../../../../utils/copiedTurns";
import { SideChatCopyRow } from "../../components/SideChatCopyRow";

/** Folds the messages a side chat copied behind one row, until the reader asks for them. */
export function useCopiedMessages({
	groups,
	sideChat,
}: {
	groups: TurnGroup[];
	sideChat: ChatPaneData["sideChat"];
}) {
	const [open, setOpen] = useState(false);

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
		leadOpen: open,
		lead: copiedPrompts ? (
			<SideChatCopyRow
				expanded={open}
				onToggle={() => setOpen(!open)}
				title={sideChat?.title}
			/>
		) : undefined,
	};
}
