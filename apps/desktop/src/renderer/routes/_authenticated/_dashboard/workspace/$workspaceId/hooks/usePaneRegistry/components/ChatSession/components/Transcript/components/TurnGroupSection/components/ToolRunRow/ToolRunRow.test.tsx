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
