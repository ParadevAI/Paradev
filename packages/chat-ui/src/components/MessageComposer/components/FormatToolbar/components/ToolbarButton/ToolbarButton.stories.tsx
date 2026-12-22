import type { Meta, StoryObj } from "@storybook/react-vite";
import { BoldIcon } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { ToolbarButton } from "./ToolbarButton";

const meta = {
	title: "Chat/ToolbarButton",
	component: ToolbarButton,
	decorators: [
		(Story) => (
			<div className="bg-background p-4 pt-16 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		label: "Bold",
		shortcut: "⌘B",
		onClick: fn(),
		children: <BoldIcon />,
	},
} satisfies Meta<typeof ToolbarButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Inactive: Story = {};

export const Active: Story = { args: { active: true } };

export const KeyboardPress: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		const button = within(canvasElement).getByRole("button", { name: "Bold" });
		await expect(button).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};

export const LongLabelTooltip: Story = {
	args: {
		label: "Durchgestrichen formatieren und die Auswahl hervorheben",
		shortcut: "⌘⇧X",
	},
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("button"));
		await within(document.body).findByRole("tooltip", {}, { timeout: 2000 });
	},
};

export const NoShortcut: Story = { args: { shortcut: undefined } };
