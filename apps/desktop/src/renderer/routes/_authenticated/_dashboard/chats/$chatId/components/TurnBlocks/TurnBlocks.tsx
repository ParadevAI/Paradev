import { ChatMarkdown } from "@superset/chat-ui/ChatMarkdown";
import { type ChatState, chatDevs } from "@superset/chats-core";
import {
	askedDevId,
	type LiveTurn,
	type LiveTurns,
} from "@superset/chats-sync";
import { useCallback } from "react";
import { AskToolItem } from "./components/AskToolItem";
import { CompactionItem } from "./components/CompactionItem";
import { OlderBlocks } from "./components/OlderBlocks";
import { SubagentToolItem } from "./components/SubagentToolItem";
import { ThoughtBlock } from "./components/ThoughtBlock";
import { ToolCallItem } from "./components/ToolCallItem";

interface TurnBlocksProps {
	state: ChatState;
	live: LiveTurns;
	turn: LiveTurn;
	/** Loads what a turn did before the first block that is here. */
	onLoadOlder?: (turnId: string) => void;
}

/**
 * What a Dev did in a turn, in order: its text, its thinking, its tool calls
 * (asks and helpers nested), and where its context was compacted.
 */
export function TurnBlocks({
	state,
	live,
	turn,
	onLoadOlder,
}: TurnBlocksProps) {
	const { turnId } = turn;
	const loadOlder = useCallback(() => {
		if (turnId) onLoadOlder?.(turnId);
	}, [turnId, onLoadOlder]);
	const chat = state.chats.find((candidate) => candidate.id === turn.groupId);
	const devs = chat ? chatDevs(state, chat) : [];
	return (
		<div className="ph-mask flex min-w-0 flex-col gap-0.5">
			{turn.stream.older && (
				<OlderBlocks
					key={turn.stream.blocks[0]?.id}
					state={turn.stream.older}
					onLoad={loadOlder}
				/>
			)}
			{turn.stream.blocks.map((block, index) => {
				if (block.kind === "text") {
					return (
						<ChatMarkdown key={block.id ?? index}>{block.text}</ChatMarkdown>
					);
				}
				if (block.kind === "thought") {
					return <ThoughtBlock key={block.id ?? index} text={block.text} />;
				}
				if (block.kind === "compaction") {
					return <CompactionItem key={block.id} block={block} />;
				}
				if (block.subagents) {
					return (
						<SubagentToolItem
							key={block.id}
							state={state}
							live={live}
							parent={turn}
							tool={block}
						/>
					);
				}
				const asked = block.ask ? askedDevId(block.ask, devs) : null;
				if (asked) {
					return (
						<AskToolItem
							key={block.id}
							state={state}
							live={live}
							parent={turn}
							tool={block}
							devId={asked}
							onLoadOlder={onLoadOlder}
						/>
					);
				}
				return <ToolCallItem key={block.id} tool={block} />;
			})}
		</div>
	);
}
