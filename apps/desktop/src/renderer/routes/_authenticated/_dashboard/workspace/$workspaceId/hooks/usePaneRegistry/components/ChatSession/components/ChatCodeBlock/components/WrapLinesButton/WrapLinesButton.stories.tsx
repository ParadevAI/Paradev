import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { WrapLinesButton } from "./WrapLinesButton";

const meta = {
	component: WrapLinesButton,
	args: { wrap: false, onChange: fn() },
} satisfies Meta<typeof WrapLinesButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Wrap lines" }),
		);
		await expect(args.onChange).toHaveBeenCalledWith(true);
	},
};

export const On: Story = {
	args: { wrap: true },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Wrap lines" }),
		);
		await expect(args.onChange).toHaveBeenCalledWith(false);
	},
};
