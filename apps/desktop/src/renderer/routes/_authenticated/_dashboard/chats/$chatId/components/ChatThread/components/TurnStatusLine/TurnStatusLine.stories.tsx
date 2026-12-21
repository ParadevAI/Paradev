import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { TurnStatusLine } from "./TurnStatusLine";

const meta = {
	component: TurnStatusLine,
	decorators: [
		(Story) => (
			<div className="w-[420px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: { name: "Juniper", status: "working" },
} satisfies Meta<typeof TurnStatusLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {};

export const Done: Story = { args: { status: "done" } };

export const Failed: Story = {
	args: { status: "failed" },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
			"Juniper couldn't finish",
		);
	},
};

export const DevGone: Story = {
	args: { name: "", status: "done" },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
			"The Dev is done",
		);
	},
};
