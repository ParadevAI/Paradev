import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";
import { CopyButton } from "./CopyButton";

const meta = {
	component: CopyButton,
	args: { label: "Copy code", text: "bun run test:stories" },
} satisfies Meta<typeof CopyButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const LargeIcon: Story = {
	args: { iconClassName: "size-5", className: "p-2" },
};

export const CopiedByKeyboard: Story = {
	play: async ({ canvasElement }) => {
		const writeText = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		await userEvent.tab();
		const button = within(canvasElement).getByRole("button", {
			name: "Copy code",
		});
		await expect(button).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await waitFor(() => expect(button).toHaveAccessibleName("Copied"));
		await expect(writeText).toHaveBeenCalledWith("bun run test:stories");
	},
};

export const CopyFails: Story = {
	play: async ({ canvasElement }) => {
		spyOn(navigator.clipboard, "writeText").mockRejectedValue(
			new DOMException("Write permission denied.", "NotAllowedError"),
		);
		spyOn(document, "execCommand").mockReturnValue(false);
		const error = spyOn(console, "error").mockImplementation(() => {});
		const button = within(canvasElement).getByRole("button");
		await userEvent.click(button);
		await waitFor(() => expect(error).toHaveBeenCalled());
		await expect(button).toHaveAccessibleName("Copy failed");
		await expect(button).toHaveFocus();
	},
};
