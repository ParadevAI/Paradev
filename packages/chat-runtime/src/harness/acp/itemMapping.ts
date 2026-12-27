import {
	codexMcpCall,
	codexMcpServer,
	mcpServerFromName,
	normalizeMcpCall,
} from "@superset/chat/core";
import type {
	ItemAttachment,
	Plan,
	ToolCall,
	ToolContent,
	ToolKind,
} from "@superset/chat/protocol";
import type {
	AcpCompactionStatus,
	AcpContentBlock,
	AcpToolCallContent,
	AcpToolCallUpdate,
} from "./wire";

const TOOL_KIND_BY_ACP: Record<string, ToolKind> = {
	read: "read",
	edit: "edit",
	delete: "delete",
	move: "move",
	search: "search",
	execute: "execute",
	think: "think",
	fetch: "fetch",
	switch_mode: "other",
	other: "other",
};

export function toolKind(kind: string | undefined): ToolKind {
	return (kind && TOOL_KIND_BY_ACP[kind]) || "other";
}

export function toolStatus(status: string | undefined): ToolCall["status"] {
	switch (status) {
		case "completed":
			return "completed";
		case "failed":
			return "failed";
		case "cancelled":
			return "canceled";
		default:
			return "running";
	}
}

export function toolCallSettled(status: string | null | undefined): boolean {
	return (
		status === "completed" || status === "failed" || status === "cancelled"
	);
}

const COMPACTION_TEXT: Record<AcpCompactionStatus, string> = {
	in_progress: "Compacting conversation history",
	completed: "Conversation history was compacted",
	cancelled: "Conversation history compaction was canceled",
	failed: "Could not compact conversation history",
};

export function compactionText(
	status: AcpCompactionStatus,
	error: string | undefined,
): string {
	return status === "failed" && error
		? `${COMPACTION_TEXT.failed}: ${error}`
		: COMPACTION_TEXT[status];
}

function planEntryStatus(status: string): Plan["entries"][number]["status"] {
	if (status === "in_progress" || status === "completed") return status;
	return "pending";
}

export function planEntryItems(
	entries: ReadonlyArray<{ content: string; status: string }>,
): Plan["entries"] {
	return entries.map((entry) => ({
		text: entry.content,
		status: planEntryStatus(entry.status),
	}));
}

export function messageText(content: readonly AcpContentBlock[]): string {
	return content
		.filter((block) => block.type === "text")
		.map((block) => block.text ?? "")
		.join("");
}

export type ToolBody = {
	content: ToolContent[];
	attachments: ItemAttachment[];
};

export type AttachmentOf = (
	block: AcpContentBlock | undefined,
	referenceId?: string,
) => ItemAttachment | null;

export function mapToolBody(
	content: AcpToolCallContent[],
	toolCallId: string,
	attachmentOf: AttachmentOf,
): ToolBody {
	const mapped: ToolContent[] = [];
	const attachments: ItemAttachment[] = [];
	for (const entry of content) {
		if (entry.type === "content" && entry.content?.type === "text") {
			mapped.push({ type: "text", text: entry.content.text ?? "" });
		} else if (entry.type === "content") {
			const attachment = attachmentOf(entry.content, `tool:${toolCallId}`);
			if (attachment) attachments.push(attachment);
		} else if (
			entry.type === "diff" &&
			entry.path &&
			entry.newText !== undefined
		) {
			mapped.push({
				type: "diff",
				path: entry.path,
				oldText: entry.oldText ?? null,
				newText: entry.newText,
				...(entry._meta?.kind === "delete" ? { deleted: true } : {}),
			});
		} else if (entry.type === "diff") {
			const patch =
				entry.patch?.text ??
				(entry.changes ?? [])
					.map((change) => `${change.operation ?? "modify"} ${change.path}`)
					.join("\n");
			if (patch) mapped.push({ type: "text", text: patch });
		} else if (entry.type === "terminal" && entry.terminalId) {
			mapped.push({ type: "text", text: `[terminal ${entry.terminalId}]` });
		}
	}
	return { content: mapped, attachments };
}

function namedMcpServer(update: AcpToolCallUpdate): ToolCall["mcpServer"] {
	const claude = update._meta?.claudeCode;
	const air = update._meta?.jetbrains?.air?.mcp;
	const server =
		mcpServerFromName(claude?.toolName) ??
		mcpServerFromName(update.name) ??
		(air && { name: air.server, tool: air.tool });
	if (!server) return;
	const source = claude?.mcpServer?.source;
	return source ? { ...server, source } : server;
}

export type AcpToolState = {
	call: ToolCall;
	codexMcp?: { output: unknown };
};

export function resolveAcpTool(
	update: AcpToolCallUpdate,
	item: ToolCall,
	previous: AcpToolState | undefined,
): AcpToolState {
	const prior = previous?.call;
	const named = namedMcpServer(update);
	// Claude also sets the MCP flag. Its raw input is the tool's arguments,
	// while Codex wraps the arguments with the server and tool identifiers.
	if (
		!named &&
		!update._meta?.claudeCode &&
		(previous?.codexMcp ||
			(!prior?.mcpServer && update._meta?.is_mcp_tool_call === true))
	) {
		const server = prior?.mcpServer ?? codexMcpServer(item.rawInput);
		const codexMcp = { output: item.rawOutput };
		const call = server
			? codexMcpCall(item, server)
			: { ...item, toolKind: "other" as const };
		return { call, codexMcp };
	}
	const server = named ?? prior?.mcpServer;
	if (!server) return { call: item };
	const source = server.source ?? prior?.mcpServer?.source;
	return {
		call: normalizeMcpCall({
			...item,
			mcpServer: source ? { ...server, source } : server,
			toolName: prior?.mcpServer && !named ? prior.toolName : item.toolName,
		}),
	};
}
