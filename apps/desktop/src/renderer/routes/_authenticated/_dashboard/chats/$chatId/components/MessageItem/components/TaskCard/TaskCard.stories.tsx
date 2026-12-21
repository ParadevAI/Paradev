import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, fn, userEvent, within } from "storybook/test";
import { NOW, STATE, task } from "../../fixtures";
import { TaskCard } from "./TaskCard";

const meta = {
	component: TaskCard,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<div className="w-[480px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		state: STATE,
		task: task("t-flights"),
		onOpen: fn(),
		onToggle: fn(),
	},
} satisfies Meta<typeof TaskCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ToDo: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", {
				name: "Complete Book the flights to Lisbon",
			}),
		);
		await expect(args.onToggle).toHaveBeenCalledOnce();
		await expect(args.onOpen).not.toHaveBeenCalled();
		await userEvent.click(canvas.getByText("Book the flights to Lisbon"));
		await expect(args.onOpen).toHaveBeenCalledOnce();
	},
};

export const InProgressAndOverdue: Story = {
	args: { task: task("t-hotel") },
};

export const Done: Story = {
	args: { task: task("t-packing") },
};
