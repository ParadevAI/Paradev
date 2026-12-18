import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { mcpNamespace } from "../appServer/index.ts";

const callKey = (toolName: string, args: unknown) =>
	`${toolName}\n${JSON.stringify(args ?? {})}`;

/**
 * The id of each MCP tool call pi makes, for its request to the server. pi's MCP tools do not
 * pass the id on, so a `tool_call` hook keeps it by tool and arguments until the request takes it.
 */
export function toolCallIds() {
	const waiting = new Map<string, string[]>();
	const ended = (toolCallId: string) => {
		for (const [key, ids] of waiting) {
			const left = ids.filter((id) => id !== toolCallId);
			if (left.length) waiting.set(key, left);
			else waiting.delete(key);
		}
	};
	const called = (event: {
		toolCallId: string;
		toolName: string;
		input: unknown;
	}) => {
		if (!event.toolName.startsWith("mcp__")) return;
		const key = callKey(event.toolName, event.input);
		waiting.set(key, [...(waiting.get(key) ?? []), event.toolCallId]);
	};
	return {
		called,
		ended,
		extension(pi: ExtensionAPI) {
			pi.on("tool_call", (event) => called(event));
			pi.on("tool_result", (event) => ended(event.toolCallId));
		},
		/** The oldest waiting call of `tool` on `server` with these arguments. */
		take(server: string, tool: string, args: unknown): string | undefined {
			const key = callKey(`mcp__${mcpNamespace(server)}__${tool}`, args);
			const [id, ...rest] = waiting.get(key) ?? [];
			if (rest.length) waiting.set(key, rest);
			else waiting.delete(key);
			return id;
		},
	};
}

export type ToolCallIds = ReturnType<typeof toolCallIds>;
