import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { CopyErrorButton } from "./CopyErrorButton";

const meta = {
	component: CopyErrorButton,
	args: { text: "The agent crashed\n\nacp agent exited (code 1)" },
} satisfies Meta<typeof CopyErrorButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Copied: Story = {
	beforeEach: () => {
		const writeText = navigator.clipboard.writeText;
		navigator.clipboard.writeText = async () => {};
		return () => {
			navigator.clipboard.writeText = writeText;
		};
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.tab();
		const button = canvas.getByRole("button", { name: "Copy error" });
		await expect(button).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(
			await canvas.findByRole("button", { name: "Copied" }),
		).toBeVisible();
	},
};
