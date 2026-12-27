import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { RunHistoryTabs } from "./RunHistoryTabs";

const meta = {
	component: RunHistoryTabs,
	args: {
		status: "all",
		scope: "mine",
		onChange: fn(),
		selectedCount: 0,
		isRunning: false,
		onRunAgain: fn(),
		children: null,
	},
} satisfies Meta<typeof RunHistoryTabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllRuns: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("tab", { name: "Needs retry" }),
		);
		await expect(args.onChange).toHaveBeenCalledWith({
			status: "unsuccessful",
			scope: "mine",
		});
	},
};

export const NeedsRetry: Story = {
	args: { status: "unsuccessful", scope: "all" },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("combobox", { name: "Owner" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("option", { name: "Only me" }),
		);
		await expect(args.onChange).toHaveBeenCalledWith({
			status: "unsuccessful",
			scope: "mine",
		});
	},
};

export const FromFailedCard: Story = {
	args: { status: "failed", scope: "all" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("tab", { selected: true }),
		).toHaveAccessibleName("Needs retry");
		await userEvent.click(canvas.getByRole("button", { name: "Clear filter" }));
		await expect(args.onChange).toHaveBeenCalledWith({
			status: "unsuccessful",
			scope: "all",
		});
	},
};

export const Selected: Story = {
	args: { status: "unsuccessful", selectedCount: 2 },
};

export const Running: Story = {
	args: { status: "unsuccessful", selectedCount: 2, isRunning: true },
};
