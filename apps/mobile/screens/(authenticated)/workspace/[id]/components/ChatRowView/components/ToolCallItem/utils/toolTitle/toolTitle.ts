import type { ToolCall } from "@superset/chat/protocol";
import { toolCallTitle } from "../../../../../../utils/toolCallTitle";
import { type FileChange, fileChangeOf } from "../fileChange";
import {
	type ShellIntent,
	toolCallCommand,
	toolCallIntent,
	unwrapShellCommand,
} from "../shellIntent";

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
	return {
		kind: "text",
		text:
			command && text.endsWith(command)
				? text.slice(0, -command.length) + unwrapShellCommand(command)
				: text,
	};
}
