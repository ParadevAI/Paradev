import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { TOOLS, toolCall } from "../../../ToolCallRow/fixtures";
import { ToolRunRow } from "./ToolRunRow";

afterEach(cleanup);

test("the summary's bright sweep shows the same text as the grey label", () => {
	const items = [1, 2, 3].map((n) =>
		toolCall({ ...TOOLS.commandRunning, id: `command-${n}` }),
	);
	const view = render(
		<ToolRunRow
			collapsed
			items={items}
			onToggle={() => {}}
			rowKey="run"
			stepTexts={["", "", ""]}
			steps={items}
		/>,
	);
	const bright =
		view.container.querySelector<HTMLElement>("button [data-text]");
	const grey = bright?.parentElement?.parentElement;
	expect(bright?.dataset.text).toBe("Ran 3 commands");
	expect(grey?.firstChild?.textContent).toBe(bright?.dataset.text);
	expect(grey?.className).not.toMatch(/first-(letter|line):/);
});

test("a mixed run counts failed MCP tools separately from shell commands", () => {
	const items = [
		toolCall({
			...TOOLS.plugin,
			title: "superhuman: get_thread",
			toolName: "superhuman/get_thread",
			mcpServer: { name: "superhuman", tool: "get_thread" },
			status: "failed",
			content: [],
		}),
		TOOLS.codexAppFailed,
		TOOLS.command,
	];
	const view = render(
		<ToolRunRow
			collapsed
			items={items}
			onToggle={() => {}}
			rowKey="mixed-run"
			stepTexts={["", "", ""]}
			steps={items}
		/>,
	);
	const summary = view.getByRole("button");
	expect(summary.textContent).toContain("Ran 1 command, used 2 tools");
	expect(summary.textContent).toContain("2 failed");
});
