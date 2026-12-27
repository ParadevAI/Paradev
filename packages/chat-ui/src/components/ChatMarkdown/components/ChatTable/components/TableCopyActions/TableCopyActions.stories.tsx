import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";
import { TableCopyActions } from "./TableCopyActions";

function WithTable({ rows }: { rows: [string, string][] }) {
	const table = useRef<HTMLTableElement>(null);
	return (
		<div className="bg-background p-4 text-foreground text-sm">
			<table className="mb-1" ref={table}>
				<thead>
					<tr>
						<th>Suite</th>
						<th>Result</th>
					</tr>
				</thead>
				<tbody>
					{rows.map(([suite, result]) => (
						<tr key={suite}>
							<td>{suite}</td>
							<td>{result}</td>
						</tr>
					))}
				</tbody>
			</table>
			<TableCopyActions table={table} />
		</div>
	);
}

const meta = {
	title: "Chat/TableCopyActions",
	component: WithTable,
	args: {
		rows: [
			["packages/chat-ui", "pass"],
			["apps/desktop", '2 failed, with "quotes"'],
		],
	},
} satisfies Meta<typeof WithTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const MarkdownFallback: Story = {
	play: async ({ canvasElement }) => {
		spyOn(navigator.clipboard, "write").mockRejectedValue(
			new Error("Rich copy unavailable"),
		);
		const writeText = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Copy table" }));
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Copied" })).toBeVisible(),
		);
		await expect(
			canvas.getByRole("button", { name: "Choose copy format" }),
		).toBeVisible();
		await expect(writeText).toHaveBeenCalledWith(
			expect.stringContaining("| apps/desktop |"),
		);
	},
};

export const FormatMenu: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Choose copy format" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("menuitem", { name: "Copy as CSV" }),
			).toBeVisible(),
		);
	},
};

export const CsvQuotesCells: Story = {
	play: async ({ canvasElement }) => {
		const writeText = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Choose copy format" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("menuitem", {
				name: "Copy as CSV",
			}),
		);
		await expect(writeText).toHaveBeenCalledWith(
			expect.stringContaining('"2 failed, with ""quotes"""'),
		);
	},
};

export const CopyFailed: Story = {
	play: async ({ canvasElement }) => {
		spyOn(navigator.clipboard, "write").mockRejectedValue(new Error("Denied"));
		spyOn(navigator.clipboard, "writeText").mockRejectedValue(
			new DOMException("Write permission denied.", "NotAllowedError"),
		);
		spyOn(console, "error").mockImplementation(() => {});
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Copy table" }));
		await expect(
			await canvas.findByRole("button", { name: "Copy failed" }),
		).toBeVisible();
	},
};

export const EmptyTable: Story = { args: { rows: [] } };

export const RichTable: Story = {
	args: { rows: [["<input>", "ready & waiting"]] },
	play: async ({ canvasElement }) => {
		const write = spyOn(navigator.clipboard, "write").mockResolvedValue(
			undefined,
		);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Copy table" }),
		);
		await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
		const item = write.mock.calls[0]?.[0][0];
		if (!item) throw new Error("Missing table clipboard item");
		const html = await (await item.getType("text/html")).text();
		const markdown = await (await item.getType("text/plain")).text();
		await expect(html).toContain("<td>&lt;input&gt;</td>");
		await expect(markdown).toContain("| <input> | ready & waiting |");
	},
};
