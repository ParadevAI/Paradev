import { useLingui } from "@lingui/react/macro";
import type { ChatRow } from "@superset/chats-core";
import { OverflowFadeContainer } from "@superset/ui/overflow-fade-container";
import { DevsStripItem } from "./components/DevsStripItem";

interface DevsStripViewProps {
	/** The 1:1s with Devs, in the order to show them. */
	rows: ChatRow[];
	/** Chats a Dev is working in. */
	workingChatIds: ReadonlySet<string>;
	onOpen: (chatId: string) => void;
}

/** The viewer's Devs as a row of faces that scrolls sideways; nothing without a Dev. */
export function DevsStripView({
	rows,
	workingChatIds,
	onOpen,
}: DevsStripViewProps) {
	const { t } = useLingui();
	if (rows.length === 0) return null;
	return (
		<nav aria-label={t({ message: "Devs" })}>
			<OverflowFadeContainer
				fadeEdges={["left", "right"]}
				observeChildren
				className="flex gap-0.5 overflow-x-auto px-2 pt-2 hide-scrollbar"
			>
				{rows.map((row) => (
					<DevsStripItem
						key={row.chat.id}
						row={row}
						isWorking={workingChatIds.has(row.chat.id)}
						onOpen={onOpen}
					/>
				))}
			</OverflowFadeContainer>
		</nav>
	);
}
