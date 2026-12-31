import { useLingui } from "@lingui/react/macro";
import { approvalAsker, type SessionSnapshot } from "@superset/chat/core";
import type {
	ApprovalRequest,
	Decision,
	UserMessage,
} from "@superset/chat/protocol";
import { View } from "react-native";
import type { ChatRow, GroupPosition } from "../../utils/chatRows";
import { ChatRowView } from "../ChatRowView";

export function ChatTranscriptRow({
	row,
	text,
	position,
	items,
	sessionId,
	harness,
	modeId,
	hostUrl,
	editing = false,
	onRespond,
	onRetryPrompt,
	onDiscardPrompt,
	onLongPressMessage,
	onEditMessage,
	onOpenActivity,
}: {
	row: ChatRow;
	text: string;
	position: GroupPosition;
	items: SessionSnapshot["items"];
	sessionId?: string;
	harness: string | undefined;
	modeId?: string | undefined;
	hostUrl?: string;
	/** The message is open in the composer. */
	editing?: boolean;
	onRespond?: (approvalId: string, decision: Decision) => Promise<void>;
	onRetryPrompt: (clientId: string) => void;
	onDiscardPrompt: (clientId: string) => void;
	onLongPressMessage?: (itemId: string) => void;
	onEditMessage?: (message: UserMessage) => void;
	onOpenActivity: (key: string) => void;
}) {
	const { t } = useLingui();
	const parent =
		row.kind === "item" ? approvalAsker(items, row.item) : undefined;
	const targetId =
		row.kind === "item" && row.item.kind === "approval_request"
			? (row.item as ApprovalRequest).targetItemId
			: null;
	const endsGroup = position === "single" || position === "last";
	return (
		<View className={endsGroup ? "pb-5" : "pb-2.5"}>
			<ChatRowView
				asker={parent ? parent.title || t({ message: "Subagent" }) : undefined}
				approvalTarget={targetId ? items.get(targetId)?.item : undefined}
				modeId={modeId}
				sessionId={sessionId}
				harness={harness}
				hostUrl={hostUrl}
				editing={editing}
				onDiscardPrompt={onDiscardPrompt}
				onLongPressMessage={onLongPressMessage}
				onEditMessage={onEditMessage}
				onOpenActivity={onOpenActivity}
				onRespond={onRespond}
				onRetryPrompt={onRetryPrompt}
				row={row}
				text={text}
			/>
		</View>
	);
}
