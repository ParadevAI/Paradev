import type { Meta, StoryObj } from "@storybook/react-vite";
import { CornerDownRight, Trash2 } from "lucide-react";
import { expect, fn, within } from "storybook/test";
import { RowAction } from "./RowAction";

const meta = {
	component: RowAction,
	args: {
		icon: Trash2,
		label: "Remove queued message",
		tooltip: "Remove",
		tabbable: true,
		onClick: fn(),
	},
	decorators: [
		(Story) => (
			<div className="@container flex w-80 justify-end">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof RowAction>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Remove: Story = {};

export const SteerWithLabel: Story = {
	args: {
		icon: CornerDownRight,
		label: "Steer",
		tooltip: "Stop the agent and send this now",
		showLabel: true,
	},
	play: async ({ canvasElement }) => {
		const button = within(canvasElement).getByRole("button", { name: "Steer" });
		const label = within(button).getByText("Steer");
		await expect(label.getBoundingClientRect().width).toBeGreaterThan(1);
	},
};
