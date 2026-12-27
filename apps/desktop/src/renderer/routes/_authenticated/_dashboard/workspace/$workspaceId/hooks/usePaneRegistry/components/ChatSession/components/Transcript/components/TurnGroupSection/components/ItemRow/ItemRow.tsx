import type { AvailableCommand, Decision, Item } from "@superset/chat/protocol";
import { isKnownItem } from "@superset/chat/protocol";
import { memo } from "react";
import type { ChatForkTarget } from "../../../../../../types";
import { pluginConnectCall } from "../../../../utils/pluginConnectCall";
import { rowKindForItem } from "../../../../utils/rowKind";
import { isNestedTool, subagentLines } from "../../../../utils/subagentLines";
import { AgentMessageRow } from "../../../AgentMessageRow";
import { ApprovalRow } from "../../../ApprovalRow";
import { NestedToolCallRow } from "../../../NestedToolCallRow";
import { NoticeRow } from "../../../NoticeRow";
import { PlanRow } from "../../../PlanRow";
import { PluginConnectPrompt } from "../../../PluginConnectPrompt";
import { ReasoningRow } from "../../../ReasoningRow";
import { ToolCallRow } from "../../../ToolCallRow";
import { UnknownItemRow } from "../../../UnknownItemRow";
import { UserMessageRow } from "../../../UserMessageRow";
import { RailStep } from "../RailStep";
import { PluginPermissionCards } from "./components/PluginPermissionCards";

export type ItemRowProps = {
	item: Item;
	childItems?: readonly Item[] | undefined;
	approvalTarget?: Item | undefined;
	asker?: string | undefined;
	afterTarget?: boolean;
	text: string;
	harness: string | undefined;
	commands?: ReadonlyMap<string, AvailableCommand> | undefined;
	pending?: boolean | undefined;
	onRespond: (approvalId: string, decision: Decision) => void;
	onFork?: ((target: ChatForkTarget) => void) | undefined;
	canForkToWorktree?: boolean;
	lastReply?: boolean;
	latest?: boolean | undefined;
	pagesShownEarlier?: string | undefined;
};

export const ItemRow = memo(function ItemRow({
	afterTarget = false,
	approvalTarget,
	asker,
	canForkToWorktree,
	childItems,
	commands,
	lastReply = false,
	latest = false,
	harness,
	item,
	onFork,
	onRespond,
	pagesShownEarlier,
	pending,
	text,
}: ItemRowProps) {
	if (rowKindForItem(item) === "unknown" || !isKnownItem(item)) {
		return <UnknownItemRow item={item} />;
	}
	switch (item.kind) {
		case "user_message":
			return (
				<UserMessageRow
					commands={commands}
					harness={harness}
					item={item}
					pending={pending}
				/>
			);
		case "agent_message":
			return (
				<AgentMessageRow
					canForkToWorktree={canForkToWorktree}
					lastReply={lastReply}
					item={item}
					onFork={onFork}
					pagesShownEarlier={pagesShownEarlier}
					text={text}
				/>
			);
		case "reasoning":
			return <ReasoningRow item={item} text={text} />;
		case "tool_call": {
			const connectCall = pluginConnectCall(item);
			if (connectCall) {
				return (
					<RailStep>
						<PluginConnectPrompt
							call={connectCall}
							fallback={<ToolCallRow item={item} />}
							latest={latest}
						/>
					</RailStep>
				);
			}
			if (subagentLines(item, childItems)) {
				return (
					<>
						<NestedToolCallRow item={item} />
						<PluginPermissionCards itemId={item.id} latest={latest} />
					</>
				);
			}
			return (
				<>
					<RailStep>
						{isNestedTool(item, childItems) ? (
							<NestedToolCallRow item={item} />
						) : (
							<ToolCallRow item={item} />
						)}
					</RailStep>
					<PluginPermissionCards itemId={item.id} latest={latest} />
				</>
			);
		}
		case "plan":
			return <PlanRow item={item} />;
		case "approval_request":
			return (
				<ApprovalRow
					afterTarget={afterTarget}
					asker={asker}
					item={item}
					onRespond={onRespond}
					target={approvalTarget}
				/>
			);
		case "notice":
			return <NoticeRow item={item} />;
	}
});
