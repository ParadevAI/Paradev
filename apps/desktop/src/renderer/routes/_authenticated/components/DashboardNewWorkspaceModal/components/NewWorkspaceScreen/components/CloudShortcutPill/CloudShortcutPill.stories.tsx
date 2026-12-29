import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { CloudShortcutPill } from "./CloudShortcutPill";

const meta = {
	component: CloudShortcutPill,
	args: { locked: false, onSelect: fn(), onDismiss: fn() },
	parameters: { layout: "centered" },
} satisfies Meta<typeof CloudShortcutPill>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Free: Story = {
	args: { locked: true },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Run in Cloud Pro" }),
		);
		await expect(args.onSelect).toHaveBeenCalledOnce();
		await expect(args.onDismiss).not.toHaveBeenCalled();
	},
};

export const Included: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Run in Cloud" }));
		await expect(args.onSelect).toHaveBeenCalledOnce();
	},
};

export const Dismiss: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Hide Run in Cloud shortcut",
			}),
		);
		await expect(args.onDismiss).toHaveBeenCalledOnce();
		await expect(args.onSelect).not.toHaveBeenCalled();
	},
};

export const Starting: Story = {
	args: { disabled: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Run in Cloud" }),
		).toBeDisabled();
	},
};
