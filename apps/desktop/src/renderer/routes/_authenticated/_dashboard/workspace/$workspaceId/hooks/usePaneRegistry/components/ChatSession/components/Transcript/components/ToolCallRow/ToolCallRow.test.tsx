import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import type { ToolCall } from "@superset/chat/protocol";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { TranscriptHarnessProvider } from "../../providers/TranscriptHarnessProvider";
import { TranscriptPluginsProvider } from "../../providers/TranscriptPluginsProvider";
import { ToolCallRow } from "./ToolCallRow";

// File icons resolve against the page URL, and the test DOM starts on about:blank.
const page = (
	window as unknown as { happyDOM: { setURL: (url: string) => void } }
).happyDOM;
beforeAll(() => page.setURL("http://localhost/"));
afterAll(() => page.setURL("about:blank"));
afterEach(cleanup);

function shellCall(
	command: string,
	content: ToolCall["content"] = [],
): ToolCall {
	return {
		id: "call-1",
		kind: "tool_call",
		title: command,
		toolKind: "execute",
		toolName: "Bash",
		status: "completed",
		startedAtMs: 1,
		rawInput: { command },
		content,
	};
}

test("a shell read shown as a read keeps its command in the body, even with no output", () => {
	const command = "/bin/zsh -lc 'cat package.json'";
	const view = render(<ToolCallRow item={shellCall(command)} />);
	expect(view.container.textContent).not.toContain("$ cat package.json");
	fireEvent.click(view.getByRole("button", { name: /package\.json/ }));
	expect(view.container.textContent).toContain("$ cat package.json");
});

test("a terminal block that prints the command is not repeated", () => {
	const view = render(
		<ToolCallRow
			item={shellCall("cat package.json", [
				{ type: "terminal", command: "cat package.json", output: "{}" },
			])}
		/>,
	);
	fireEvent.click(view.getByRole("button", { name: /package\.json/ }));
	expect(
		view.container.textContent?.match(/\$ cat package\.json/g),
	).toHaveLength(1);
});

test("a created Paradev task shows its label and a chip for the task", () => {
	const view = render(
		<ToolCallRow
			item={{
				id: "call-2",
				kind: "tool_call",
				title: "mcp__paradev__tasks_create",
				toolKind: "other",
				toolName: "mcp__paradev__tasks_create",
				status: "completed",
				startedAtMs: 1,
				content: [],
				rawOutput: { structuredContent: { task: { title: "Fix login" } } },
				mcpServer: { name: "paradev", tool: "tasks_create" },
			}}
		/>,
	);
	expect(view.container.textContent).toContain("Created task");
	expect(view.getByRole("button", { name: "Created task" })).toBeDefined();
	expect(
		view.container.querySelector('[data-chip-kind="task"]')?.textContent,
	).toBe("Fix login");
});

function mcpCall(server: string, tool: string): ToolCall {
	return {
		id: "call-mcp",
		kind: "tool_call",
		title: `mcp__${server}__${tool}`,
		toolKind: "other",
		toolName: `mcp__${server}__${tool}`,
		status: "completed",
		startedAtMs: 1,
		content: [],
		mcpServer: { name: server, tool },
	};
}

function renderWithPlugin(item: ToolCall, plugin: string, harness?: string) {
	return render(
		<TranscriptHarnessProvider value={harness}>
			<TranscriptPluginsProvider
				value={[{ name: plugin, displayName: plugin, description: "" }]}
			>
				<ToolCallRow item={item} />
			</TranscriptPluginsProvider>
		</TranscriptHarnessProvider>,
	);
}

test("an MCP call of an installed plugin shows its icon and the tool name", () => {
	const view = renderWithPlugin(mcpCall("linear", "list_issues"), "linear");
	expect(view.container.textContent).toBe("list_issues");
	expect(view.container.querySelector("svg, img")).not.toBeNull();
});

test("an MCP call of a server no plugin matches keeps its raw title and has no icon", () => {
	const view = render(<ToolCallRow item={mcpCall("linear", "list_issues")} />);
	expect(view.container.textContent).toBe("mcp__linear__list_issues");
	expect(view.container.querySelector("svg, img")).toBeNull();
});

test("a pdev MCP call to a hyphenated plugin matches it by its underscored name", () => {
	const view = renderWithPlugin(
		mcpCall("google_calendar", "list_events"),
		"google-calendar",
		"pdev-acp",
	);
	expect(view.container.textContent).toBe("list_events");
	expect(view.container.querySelector("svg, img")).not.toBeNull();
});

test("a Claude server named like a hyphenated plugin with `_` is not that plugin", () => {
	const view = renderWithPlugin(
		mcpCall("google_calendar", "list_events"),
		"google-calendar",
		"claude-acp",
	);
	expect(view.container.textContent).toBe("mcp__google_calendar__list_events");
	expect(view.container.querySelector("svg, img")).toBeNull();
});

test("a Codex ACP call shows the installed plugin and drops the server prefix", () => {
	const view = renderWithPlugin(
		{ ...mcpCall("superhuman", "get_thread"), title: "superhuman: get_thread" },
		"superhuman",
		"codex-acp",
	);
	expect(view.container.textContent).toBe("get_thread");
	expect(view.container.querySelector("svg")).not.toBeNull();
});

test("an unlinked account reported by a tool cannot prompt the viewer to connect", () => {
	const item: ToolCall = {
		...mcpCall("mail", "lookup"),
		status: "failed",
		rawOutput: { structuredContent: { error: "account_not_linked" } },
	};
	const view = render(
		<TranscriptPluginsProvider value={[]} access="owner">
			<ToolCallRow item={item} />
		</TranscriptPluginsProvider>,
	);
	expect(view.container.textContent).toContain(
		"The tool reported an unlinked account.",
	);
	expect(view.container.textContent).not.toContain("Ask the workspace owner");
	expect(view.container.querySelector("a")).toBeNull();
});
