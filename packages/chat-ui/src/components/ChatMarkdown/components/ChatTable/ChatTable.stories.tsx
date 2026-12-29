import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
	WIDE_PANE,
} from "../../../../utils/storyLayout";
import { ChatMarkdown } from "../../ChatMarkdown";
import { ChatTable } from "./ChatTable";

function TableReply({ markdown }: { markdown: string }) {
	return (
		<ChatMarkdown complete components={{ table: ChatTable }}>
			{markdown}
		</ChatMarkdown>
	);
}

const RESULTS = `| Suite | Tests | Result |
| --- | ---: | --- |
| \`packages/chat-ui\` | 214 | pass |
| \`packages/host-service\` | 412 | pass |
| \`apps/desktop\` | 1 038 | 2 failed |`;

const UNBROKEN = `sk_live_${"0123456789abcdef".repeat(12)}`;

const WIDE = `| ${Array.from({ length: 9 }, (_, index) => `Column ${index + 1}`).join(" | ")} |
| ${Array.from({ length: 9 }, () => "---").join(" | ")} |
| ${UNBROKEN} | ${Array.from({ length: 8 }, () => "a value that is wide").join(" | ")} |`;

const MANY_ROWS = `| Step | Owner | Status |
| --- | --- | --- |
${Array.from({ length: 40 }, (_, index) => `| Step ${index + 1} | desktop | done |`).join("\n")}`;

const EMPTY_CELLS = `| Suite | Tests | Result |
| --- | --- | --- |
| \`packages/chat-ui\` |  |  |
|  | 412 |  |`;

const meta = {
	title: "Chat/ChatTable",
	component: TableReply,
	decorators: [paneOf(640)],
	args: { markdown: RESULTS },
} satisfies Meta<typeof TableReply>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Results: Story = {};

export const EmptyCells: Story = { args: { markdown: EMPTY_CELLS } };

export const ManyRows: Story = { args: { markdown: MANY_ROWS } };

export const CopyAsCsvByKeyboard: Story = {
	play: async ({ canvasElement }) => {
		const writeText = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const canvas = within(canvasElement);
		await userEvent.tab();
		await userEvent.tab();
		await expect(
			canvas.getByRole("button", { name: "Choose copy format" }),
		).toHaveFocus();
		await userEvent.keyboard("{ArrowDown}");
		const menu = within(document.body);
		await waitFor(() =>
			expect(
				menu.getByRole("menuitem", { name: "Copy as Markdown" }),
			).toHaveFocus(),
		);
		await userEvent.keyboard("{ArrowDown}{Enter}");
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Copied" })).toBeVisible(),
		);
		await expect(writeText).toHaveBeenCalledWith(
			expect.stringContaining("apps/desktop,1 038,2 failed"),
		);
	},
};

export const WideNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: { markdown: WIDE },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		const scroller = within(pane).getByRole("table").parentElement;
		if (!scroller) throw new Error("no scroller");
		await expectInside(pane, [
			scroller,
			...within(pane).getAllByRole("button"),
		]);
		await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
		const lastHeader = within(pane).getByRole("columnheader", {
			name: "Column 9",
		});
		scroller.scrollLeft = scroller.scrollWidth;
		await expectInside(scroller, [lastHeader]);
		scroller.scrollLeft = 0;
		await expectNoPageScroll(canvasElement);
	},
};

export const Wide: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
	decorators: [paneOf(WIDE_PANE)],
	args: { markdown: WIDE },
};

export const ExpandedTable: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		markdown: `| Suite | Platform | Passed | Failed | Skipped | Duration | Result |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| packages/chat-ui | Chromium | 214 | 0 | 0 | 14s | Pass |
| packages/host-service | Linux | 412 | 0 | 3 | 21s | Pass |
| apps/desktop | macOS | 1036 | 2 | 0 | 46s | Failed |`,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const expand = await canvas.findByRole("button", { name: "Expand table" });
		await userEvent.click(expand);
		const dialog = await within(document.body).findByRole("dialog", {
			name: "Table",
		});
		await waitFor(() => expect(dialog).toBeVisible());
		const expanded = within(dialog);
		await expect(
			expanded.getByRole("columnheader", { name: "Result" }),
		).toBeVisible();
		await expect(
			expanded.getByRole("button", { name: "Copy table" }),
		).toBeVisible();
		await expect(
			expanded.queryByRole("button", { name: "Expand table" }),
		).toBeNull();
		const write = spyOn(navigator.clipboard, "write").mockResolvedValue(
			undefined,
		);
		await userEvent.click(expanded.getByRole("button", { name: "Copy table" }));
		const item = write.mock.calls[0]?.[0][0];
		if (!item) throw new Error("Missing table clipboard item");
		const markdown = await (await item.getType("text/plain")).text();
		await expect(markdown).toContain(
			"| apps/desktop | macOS | 1036 | 2 | 0 | 46s | Failed |",
		);
	},
};
