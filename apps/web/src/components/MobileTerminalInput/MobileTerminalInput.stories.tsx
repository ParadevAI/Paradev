import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { MobileTerminalInput } from "./MobileTerminalInput";

const meta = {
	title: "Terminal/Mobile input",
	component: MobileTerminalInput,
	args: { onSend: fn(), visibility: "always" },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-sm pt-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof MobileTerminalInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByPlaceholderText("Type here to send to the terminal"),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Ctrl-C" })).toBeVisible();
	},
};

export const Focused: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const input = canvas.getByRole("textbox", { name: "Terminal input" });
		await userEvent.click(input);
		await expect(input).not.toHaveAttribute("placeholder");
		await userEvent.click(canvas.getByRole("button", { name: "Ctrl-C" }));
		await expect(args.onSend).toHaveBeenCalledWith("\x03");
		await expect(input).toHaveFocus();
	},
};
