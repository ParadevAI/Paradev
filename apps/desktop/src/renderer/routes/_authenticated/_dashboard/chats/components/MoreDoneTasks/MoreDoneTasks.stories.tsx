import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { MoreDoneTasks } from "./MoreDoneTasks";

const meta = {
	component: MoreDoneTasks,
	decorators: [
		(Story) => (
			<div className="w-80 bg-background p-4">
				<Story />
			</div>
		),
	],
	args: { status: "more", onLoadMore: fn() },
} satisfies Meta<typeof MoreDoneTasks>;

export default meta;
type Story = StoryObj<typeof meta>;

export const More: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Show more" }),
		);
		await expect(args.onLoadMore).toHaveBeenCalledOnce();
	},
};

export const Loading: Story = {
	args: { status: "loading" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("img", { name: "Loading…" })).toBeVisible();
		await expect(canvas.queryByRole("button")).toBeNull();
	},
};

export const Failed: Story = {
	args: { status: "failed" },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Retry" }),
		);
		await expect(args.onLoadMore).toHaveBeenCalledOnce();
	},
};
