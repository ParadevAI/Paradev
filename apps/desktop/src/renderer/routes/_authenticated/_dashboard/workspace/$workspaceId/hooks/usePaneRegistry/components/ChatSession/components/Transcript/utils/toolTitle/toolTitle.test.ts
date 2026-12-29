import { expect, test } from "bun:test";
import type { ToolCall } from "@superset/chat/protocol";
import { toolTitle, toolTitleText } from "./toolTitle";

const tool: ToolCall = {
	id: "tool",
	kind: "tool_call",
	startedAtMs: 0,
	title: "Edit",
	toolKind: "edit",
	toolName: "edit",
	status: "completed",
	content: [
		{ type: "diff", path: "/project/login.ts", oldText: "old", newText: "new" },
	],
};

test("search and display share the translated file change label", () => {
	const translate = () => "Modifié";
	const title = toolTitle(tool, translate);
	expect(title.label).toBe("Modifié");
	expect(toolTitleText(tool, translate)).toBe(
		`${title.label} ${title.change?.name}`,
	);
});

test("a single-file MCP edit keeps both the file label and plugin identity", () => {
	const title = toolTitle(
		{ ...tool, mcpServer: { name: "linear", tool: "edit" } },
		undefined,
		[{ name: "linear" }],
	);
	expect(title.pluginName).toBe("linear");
	expect(title.change?.name).toBe("login.ts");
});

test("a running terminal uses its displayed label", () => {
	expect(
		toolTitleText({
			...tool,
			title: "Terminal",
			toolKind: "execute",
			status: "running",
			content: [],
		}),
	).toBe("Running");
});

test("an installed plugin uses its displayed tool name", () => {
	const mcp: ToolCall = {
		...tool,
		title: "mcp__github__search",
		content: [],
		mcpServer: { name: "github", tool: "search" },
	};
	expect(toolTitleText(mcp, undefined, [{ name: "github" }])).toBe("search");
	expect(toolTitleText(mcp)).toBe("mcp__github__search");
});

test("a shell read is found by what the row shows, not the raw command", () => {
	const read: ToolCall = {
		...tool,
		title: "Running cat package.json",
		toolKind: "execute",
		content: [],
		rawInput: { command: "cat package.json" },
	};
	const title = toolTitle(read, () => "Read");
	expect(title.intent).toEqual({ verb: "read", path: "package.json" });
	expect(title.command).toBe(false);
	expect(toolTitleText(read, () => "Read")).toBe("Read package.json");
});

test("a command title is unwrapped and set as a command; a description is not", () => {
	const run: ToolCall = {
		...tool,
		title: "/bin/zsh -lc 'bun test'",
		toolKind: "execute",
		content: [],
		rawInput: { command: "/bin/zsh -lc 'bun test'" },
	};
	expect(toolTitle(run)).toMatchObject({ label: "bun test", command: true });
	expect(
		toolTitle({
			...run,
			title: "Run the unit tests",
			rawInput: { command: "bun test" },
		}),
	).toMatchObject({ label: "Run the unit tests", command: false });
});

test("a Paradev tool reads as its translated action, not its raw name", () => {
	const list: ToolCall = {
		...tool,
		title: "mcp__superset__tasks_list",
		toolKind: "other",
		content: [],
		mcpServer: { name: "superset", tool: "tasks_list" },
	};
	expect(toolTitleText(list, undefined, [{ name: "superset" }])).toBe(
		"Listed tasks",
	);
	expect(toolTitleText({ ...list, status: "running" })).toBe("Listing tasks");
});

test("display and search use the same app label and preserve descriptive titles", () => {
	const item: ToolCall = {
		...tool,
		toolKind: "other",
		content: [],
		title: "codex_apps: google_calendar.events.list",
		mcpServer: { name: "codex_apps", tool: "google_calendar.events.list" },
	};
	expect(toolTitle(item)).toMatchObject({
		pluginName: "google-calendar",
		label: "events.list",
		command: false,
	});
	expect(toolTitleText(item)).toBe("events.list");
	expect(
		toolTitleText({
			...item,
			title: "mcp.codex_apps.google_calendar.events.list",
		}),
	).toBe("events.list");
	expect(toolTitleText({ ...item, title: "Look up the meeting time" })).toBe(
		"Look up the meeting time",
	);
});

test("unknown and malformed app names retain their full label", () => {
	for (const name of [
		"unknown_app.run",
		".lookup",
		"stripe.",
		"stripe..lookup",
		"list_tools",
	]) {
		const title = `codex_apps: ${name}`;
		const displayed = toolTitle({
			...tool,
			title,
			content: [],
			mcpServer: { name: "codex_apps", tool: name },
		});
		expect(displayed.label).toBe(title);
		expect(displayed.pluginName).toBeUndefined();
	}
});
