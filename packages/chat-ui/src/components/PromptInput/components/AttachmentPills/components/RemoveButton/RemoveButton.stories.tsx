import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { RemoveButton } from "./RemoveButton";

const meta = {
	title: "Chat/RemoveButton",
	component: RemoveButton,
	decorators: [
		(Story) => (
			<div className="relative size-16 rounded-xl border border-border bg-foreground/[0.04]">
				<Story />
			</div>
		),
	],
	args: { onClick: fn() },
} satisfies Meta<typeof RemoveButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnAPill: Story = {};

export const KeyboardPress: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		const button = within(canvasElement).getByRole("button", {
			name: "Remove attachment",
		});
		await expect(button).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};
