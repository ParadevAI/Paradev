import {
	commandTitle,
	type FileChange,
	fileChangeOf,
	type ShellIntent,
	toolCallCommand,
	toolCallIntent,
} from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import { toolCallTitle } from "../../../../../../utils/toolCallTitle";

export type ToolTitle =
	| { kind: "change"; change: FileChange }
	| { kind: "intent"; intent: ShellIntent }
	| { kind: "text"; text: string };

export function toolTitle(item: ToolCall): ToolTitle {
	const change = fileChangeOf(item);
	if (change) return { kind: "change", change };
	const text = toolCallTitle(item);
	if (item.mcpServer) return { kind: "text", text };
	const intent = toolCallIntent(item);
	if (intent) return { kind: "intent", intent };
	const command = item.toolKind === "execute" ? toolCallCommand(item) : null;
	return { kind: "text", text: command ? commandTitle(text, command) : text };
}
