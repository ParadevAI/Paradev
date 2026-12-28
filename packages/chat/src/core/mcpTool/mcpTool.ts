import type { ToolCall, ToolContent } from "../../protocol/items";
import type { StoredItem } from "../reducer/reducer";

type McpServer = NonNullable<ToolCall["mcpServer"]>;

export function mcpServerFromName(
	name: string | null | undefined,
): McpServer | undefined {
	const match = /^mcp__(.+?)__(.+)$/.exec(name ?? "");
	return match?.[1] && match[2]
		? { name: match[1], tool: match[2] }
		: undefined;
}

export function mcpServerOf(call: ToolCall): McpServer | undefined {
	return call.mcpServer ?? mcpServerFromName(call.toolName);
}

function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

export function codexMcpServer(input: unknown): McpServer | undefined {
	if (!record(input)) return;
	const { server, tool } = input;
	if (
		typeof server !== "string" ||
		!server.trim() ||
		typeof tool !== "string" ||
		!tool.trim()
	)
		return;
	return { name: server, tool };
}

function resultContent(output: unknown): ToolContent[] {
	if (!record(output)) return [];
	const parts: ToolContent[] = [];
	const other: unknown[] = [];
	if (Array.isArray(output.content)) {
		for (const block of output.content) {
			if (
				record(block) &&
				block.type === "text" &&
				typeof block.text === "string"
			) {
				if (block.text) parts.push({ type: "text", text: block.text });
			} else other.push(block);
		}
	}
	if (!parts.length && typeof output.message === "string" && output.message) {
		parts.push({ type: "text", text: output.message });
	}
	if (other.length || output.structuredContent != null) {
		const details = {
			...(other.length ? { content: other } : {}),
			structuredContent: output.structuredContent,
		};
		parts.push({ type: "text", text: JSON.stringify(details, null, 2) });
	}
	return parts;
}

export function normalizeMcpCall(call: ToolCall): ToolCall {
	const server = mcpServerOf(call);
	if (!server) return call;
	const toolKind = call.toolKind === "execute" ? "other" : call.toolKind;
	const status =
		call.status === "completed" &&
		record(call.rawOutput) &&
		call.rawOutput.isError === true
			? "failed"
			: call.status;
	const body =
		!call.bodyOmitted && !call.content.length && call.rawOutput
			? resultContent(call.rawOutput)
			: undefined;
	const content = body?.length ? body : call.content;
	if (
		server === call.mcpServer &&
		toolKind === call.toolKind &&
		status === call.status &&
		content === call.content
	)
		return call;
	return { ...call, mcpServer: server, toolKind, status, content };
}

export function codexMcpCall(call: ToolCall, server: McpServer): ToolCall {
	const output = call.rawOutput;
	const error =
		record(output) && record(output.error) ? output.error : undefined;
	const result = record(output) ? output.result : undefined;
	const rawOutput = error ?? result ?? output;
	const toolName = `${server.name}/${server.tool}`;
	return normalizeMcpCall({
		...call,
		title:
			call.title && call.title !== "Tool call"
				? call.title
				: `${server.name}: ${server.tool}`,
		toolName,
		mcpServer: server,
		status: error && call.status === "completed" ? "failed" : call.status,
		...(rawOutput !== undefined ? { rawOutput } : {}),
	});
}

export function isCodexMcpTitle(title: string, server: McpServer): boolean {
	return (
		title === `${server.name}: ${server.tool}` ||
		title === `mcp.${server.name}.${server.tool}`
	);
}

// Older Codex ACP journals dropped the MCP flag. Require the complete adapter
// signature before recovering the identity, never a title or tool argument alone.
function restoreCall(call: ToolCall, harness: string | undefined): ToolCall {
	if (
		harness === "codex-acp" &&
		call.toolName === "execute" &&
		call.toolKind === "execute" &&
		!call.mcpServer &&
		record(call.rawInput) &&
		"arguments" in call.rawInput &&
		!("command" in call.rawInput) &&
		!call.content.some((part) => part?.type === "terminal")
	) {
		const server = codexMcpServer(call.rawInput);
		if (server && isCodexMcpTitle(call.title, server))
			return codexMcpCall(call, server);
	}
	return normalizeMcpCall(call);
}

export function normalizeStoredItem(
	stored: StoredItem,
	harness: string | undefined,
): StoredItem {
	if (stored.item.kind !== "tool_call") return stored;
	const call = stored.item as ToolCall;
	if (!Array.isArray(call.content) || typeof call.toolName !== "string")
		return stored;
	const item = restoreCall(call, harness);
	return item === call ? stored : { ...stored, item };
}
