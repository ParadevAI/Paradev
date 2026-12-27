import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ContextButton } from "./ContextButton";

const meta = {
	title: "Chat/ContextButton",
	component: ContextButton,
	args: { onClick: fn() },
} satisfies Meta<typeof ContextButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Enabled: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		const button = within(canvasElement).getByRole("button", {
			name: "Add files, apps, and more",
		});
		await expect(button).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};

export const Disabled: Story = {
	args: { disabled: true },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await expect(args.onClick).not.toHaveBeenCalled();
	},
};
