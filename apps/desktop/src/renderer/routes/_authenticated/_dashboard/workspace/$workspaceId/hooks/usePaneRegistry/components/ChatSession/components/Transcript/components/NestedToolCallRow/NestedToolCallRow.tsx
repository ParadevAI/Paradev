import type { ToolCall } from "@superset/chat/protocol";
import { useNestedItems } from "../../providers/NestedItemsProvider";
import { subagentLines } from "../../utils/subagentLines";
import { ChildItemsList } from "../ChildItemsList";
import { SubagentEventLine } from "../SubagentEventLine";
import { ToolCallRow } from "../ToolCallRow";

export function NestedToolCallRow({
	item,
	grouped = false,
}: {
	item: ToolCall;
	grouped?: boolean;
}) {
	const { childrenByParent } = useNestedItems();
	const children = childrenByParent.get(item.id);
	const lines = subagentLines(item, children);
	if (lines)
		return (
			<>
				{lines.map((line) => (
					<SubagentEventLine item={line} key={line.id} />
				))}
			</>
		);
	if (!children || children.length === 0)
		return <ToolCallRow grouped={grouped} item={item} />;
	return (
		<>
			<ToolCallRow grouped={grouped} item={item} />
			<ChildItemsList parentId={item.id} />
		</>
	);
}
