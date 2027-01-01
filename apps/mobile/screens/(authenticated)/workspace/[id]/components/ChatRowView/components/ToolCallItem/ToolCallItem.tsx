import {
	effectiveToolKind,
	fileChangeOf,
	toolCallCommand,
	unwrapShellCommand,
} from "@superset/chat/core";
import type { ToolCall, ToolKind } from "@superset/chat/protocol";
import { useItemBody } from "@superset/chat/react";
import {
	ArrowRightLeft,
	Brain,
	FilePen,
	FileText,
	Globe,
	type LucideIcon,
	Search,
	SquareTerminal,
	Trash2,
	Wrench,
} from "lucide-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import { ToolCallRow } from "@/components/ai-elements/tool-call-row";
import { isRawMcpTitle } from "../../../../utils/toolCallTitle";
import { ToolStatusLabel } from "../ToolStatusLabel";
import { hasPluginIcon, PluginIcon } from "./components/PluginIcon";
import { RunningTime } from "./components/RunningTime";
import { TextContent } from "./components/TextContent";
import { ToolCallTitle } from "./components/ToolCallTitle";
import { ToolContentList } from "./components/ToolContentList";
import { diffStats } from "./utils/diffText";

const ICON_BY_KIND: Record<ToolKind, LucideIcon> = {
	read: FileText,
	edit: FilePen,
	delete: Trash2,
	move: ArrowRightLeft,
	search: Search,
	execute: SquareTerminal,
	think: Brain,
	fetch: Globe,
	other: Wrench,
};

export function ToolCallItem({ item }: { item: ToolCall }) {
	useItemBody(item);
	const stats = useMemo(
		() => (fileChangeOf(item) ? diffStats(item.content) : null),
		[item],
	);
	const command =
		item.toolKind === "execute" &&
		!item.content.some((content) => content.type === "terminal")
			? toolCallCommand(item)
			: null;

	const server = isRawMcpTitle(item) ? item.mcpServer : undefined;
	const branded = server && hasPluginIcon(server.name) ? server : undefined;

	return (
		<ToolCallRow
			description={server && !branded ? server.name : undefined}
			icon={ICON_BY_KIND[effectiveToolKind(item)] ?? Wrench}
			leading={branded ? <PluginIcon pluginName={branded.name} /> : undefined}
			isPending={item.status === "running"}
			statusNode={
				item.status === "running" ? (
					<RunningTime startedAtMs={item.startedAtMs} />
				) : (
					<ToolStatusLabel status={item.status} />
				)
			}
			title={<ToolCallTitle item={item} stats={stats} />}
		>
			{command || item.content.length > 0 ? (
				<View className="gap-2 py-1 pl-3">
					{command ? (
						<TextContent text={`$ ${unwrapShellCommand(command)}`} />
					) : null}
					<ToolContentList items={item.content} />
				</View>
			) : null}
		</ToolCallRow>
	);
}
