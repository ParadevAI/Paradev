import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { SketchBar } from "../SketchBar";
import { RevealRow } from "./RevealRow";

const ROW_WIDTHS = ["46%", "74%", "64%", "30%"];

const meta = {
	component: RevealRow,
	decorators: [
		(Story) => (
			<div className="flex w-72 flex-col gap-2 rounded-lg border border-border bg-background p-3">
				<Story />
			</div>
		),
	],
	args: { play: false, index: 0, children: null },
	render: (args) => (
		<>
			{ROW_WIDTHS.map((width, index) => (
				<RevealRow key={width} {...args} index={index}>
					<span data-testid="row" className="flex items-center gap-1.5">
						<SketchBar width={width} />
					</span>
				</RevealRow>
			))}
		</>
	),
} satisfies Meta<typeof RevealRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const rowsOf = (canvasElement: HTMLElement) =>
	within(canvasElement)
		.getAllByTestId("row")
		.map((row) => row.parentElement as HTMLElement);

export const Revealing: Story = {
	args: { play: true },
	play: async ({ canvasElement }) => {
		const rows = rowsOf(canvasElement);
		await expect(rows).toHaveLength(ROW_WIDTHS.length);
		await waitFor(() =>
			expect(
				getComputedStyle(rows[rows.length - 1] as HTMLElement).opacity,
			).toBe("1"),
		);
	},
};
