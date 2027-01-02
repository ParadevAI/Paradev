import { Trans } from "@lingui/react/macro";
import { isEditableMessage } from "@superset/chat/core";
import type {
	ApprovalRequest,
	Decision,
	Item,
	Notice,
	Plan,
	Reasoning as ReasoningItem,
	ToolCall,
	UserMessage,
} from "@superset/chat/protocol";
import { memo } from "react";
import {
	Reasoning,
	ReasoningContent,
	ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import type { ChatRow, WorkingState } from "../../utils/chatRows";
import { SystemLine } from "../SystemLine";
import { ActivityRow } from "./components/ActivityRow";
import { AgentMessage } from "./components/AgentMessage";
import { ApprovalCard } from "./components/ApprovalCard";
import { PlanCard } from "./components/PlanCard";
import { ToolCallItem } from "./components/ToolCallItem";
import { ToolRunItem } from "./components/ToolRunItem";
import { TurnEndLine } from "./components/TurnEndLine";
import { UserMessageBubble } from "./components/UserMessageBubble";
import { WorkingLine } from "./components/WorkingLine";

interface ChatRowViewProps {
	/** Absent in read-only views, where question answers stay local. */
	sessionId?: string | undefined;
	row: ChatRow;
	asker?: string | undefined;
	/** The tool call an approval row waits on. */
	approvalTarget?: Item | undefined;
	modeId?: string | undefined;
	/** The streamed text for a message or thought, else its stored text. */
	text: string;
	harness: string | undefined;
	hostUrl?: string;
	/** The message is open in the composer. */
	editing?: boolean;
	/** Absent in read-only views, which draw approvals without their buttons. */
	onRespond?: (approvalId: string, decision: Decision) => Promise<void>;
	onRetryPrompt: (clientId: string) => void;
	onDiscardPrompt: (clientId: string) => void;
	/** Absent in read-only views, which offer no branching. */
	onBranchMessage?: (itemId: string) => void;
	/** Absent while the chat cannot rewind. */
	onEditMessage?: (message: UserMessage) => void;
	onOpenActivity: (key: string) => void;
}

function sameWorking(a?: WorkingState, b?: WorkingState): boolean {
	return (
		a?.startedAtMs === b?.startedAtMs &&
		a?.live === b?.live &&
		a?.phase === b?.phase &&
		a?.inputRequested === b?.inputRequested
	);
}

function sameRow(a: ChatRow, b: ChatRow): boolean {
	if (a.kind === "item" && b.kind === "item")
		return a.item === b.item && a.afterTarget === b.afterTarget;
	if (a.kind === "outbox" && b.kind === "outbox") return a.entry === b.entry;
	if (a.kind === "tool_run" && b.kind === "tool_run")
		return (
			a.items.length === b.items.length &&
			a.items.every((item, index) => item === b.items[index])
		);
	if (a.kind === "working" && b.kind === "working")
		return sameWorking(a.working, b.working);
	if (a.kind === "turn_end" && b.kind === "turn_end")
		return a.durationMs === b.durationMs && a.stopped === b.stopped;
	if (a.kind === "activity" && b.kind === "activity")
		return (
			sameWorking(a.working, b.working) &&
			a.rows.length === b.rows.length &&
			a.rows.every((row, index) => {
				const other = b.rows[index];
				return other !== undefined && sameRow(row, other);
			})
		);
	if (a.kind === "turn_status" && b.kind === "turn_status")
		return a.status === b.status && a.message === b.message;
	return a.kind === b.kind;
}

export const ChatRowView = memo(
	function ChatRowView({
		sessionId,
		row,
		asker,
		approvalTarget,
		modeId,
		text,
		harness,
		hostUrl,
		editing = false,
		onRespond,
		onRetryPrompt,
		onDiscardPrompt,
		onBranchMessage,
		onEditMessage,
		onOpenActivity,
	}: ChatRowViewProps) {
		switch (row.kind) {
			case "working":
				return <WorkingLine working={row.working} />;
			case "turn_end":
				return (
					<TurnEndLine durationMs={row.durationMs} stopped={row.stopped} />
				);
			case "outbox":
				return (
					<UserMessageBubble
						content={row.entry.content}
						harness={harness}
						hostUrl={hostUrl}
						pending={{
							failed: row.entry.state === "failed",
							onRetry: () => onRetryPrompt(row.entry.clientId),
							onDiscard: () => onDiscardPrompt(row.entry.clientId),
						}}
					/>
				);
			case "turn_status":
				return (
					<SystemLine
						tone={
							row.status === "failed" || row.status === "model_unavailable"
								? "error"
								: "muted"
						}
					>
						{row.status === "paused" ? (
							<Trans>Paused when Paradev closed</Trans>
						) : row.status === "interrupted" ? (
							<Trans>Stopped</Trans>
						) : row.status === "limited" ? (
							<Trans>Stopped by the usage limit</Trans>
						) : row.status === "model_unavailable" ? (
							<Trans>This model isn't available</Trans>
						) : (
							(row.message ?? <Trans>The turn failed</Trans>)
						)}
					</SystemLine>
				);
			case "tool_run":
				return <ToolRunItem items={row.items} />;
			case "activity":
				return (
					<ActivityRow
						onPress={() => onOpenActivity(row.key)}
						rows={row.rows}
						working={row.working}
					/>
				);
			case "item":
				break;
		}

		const item = row.item;
		switch (item.kind) {
			case "user_message": {
				const message = item as UserMessage;
				const editable =
					!message.parentItemId && isEditableMessage(message, harness);
				return (
					<UserMessageBubble
						content={message.content}
						onEdit={
							onEditMessage && editable && !editing
								? () => onEditMessage(message)
								: undefined
						}
						editing={editing}
						sessionId={sessionId}
						harness={harness}
						hostUrl={hostUrl}
					/>
				);
			}
			case "agent_message":
				return (
					<AgentMessage
						onBranch={
							onBranchMessage ? () => onBranchMessage(item.id) : undefined
						}
						streaming={item.completedAtMs === undefined}
						text={text}
					/>
				);
			case "reasoning": {
				const streaming = item.completedAtMs === undefined;
				const duration =
					item.completedAtMs === undefined
						? undefined
						: Math.round((item.completedAtMs - item.startedAtMs) / 1000);
				return (
					<Reasoning
						className="mb-0 w-full"
						duration={duration}
						isStreaming={streaming}
					>
						<ReasoningTrigger />
						<ReasoningContent>
							{text || ((item as ReasoningItem).summary ?? "")}
						</ReasoningContent>
					</Reasoning>
				);
			}
			case "tool_call":
				return <ToolCallItem item={item as ToolCall} />;
			case "plan":
				return <PlanCard plan={item as Plan} />;
			case "approval_request":
				return (
					<ApprovalCard
						afterTarget={row.afterTarget}
						approval={item as ApprovalRequest}
						sessionId={sessionId}
						asker={asker}
						target={approvalTarget}
						modeId={modeId}
						onRespond={onRespond}
					/>
				);
			case "notice": {
				const notice = item as Notice;
				if (!notice.text) return null;
				return (
					<SystemLine tone={notice.noticeKind === "error" ? "error" : "muted"}>
						{notice.text}
					</SystemLine>
				);
			}
			default:
				return null;
		}
	},
	(prev, next) =>
		prev.sessionId === next.sessionId &&
		sameRow(prev.row, next.row) &&
		prev.asker === next.asker &&
		prev.approvalTarget === next.approvalTarget &&
		prev.modeId === next.modeId &&
		prev.text === next.text &&
		prev.harness === next.harness &&
		prev.hostUrl === next.hostUrl &&
		prev.editing === next.editing &&
		prev.onRespond === next.onRespond &&
		prev.onRetryPrompt === next.onRetryPrompt &&
		prev.onDiscardPrompt === next.onDiscardPrompt &&
		prev.onBranchMessage === next.onBranchMessage &&
		prev.onEditMessage === next.onEditMessage &&
		prev.onOpenActivity === next.onOpenActivity,
);
