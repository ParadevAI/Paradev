import type { Meta, StoryObj } from "@storybook/react-vite";
import { CodeXml, Maximize2 } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { FenceButton } from "./FenceButton";

const meta = {
	component: FenceButton,
	args: { icon: CodeXml, label: "Show code", onClick: fn() },
} satisfies Meta<typeof FenceButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Pressed: Story = {
	args: { label: "Wrap lines", pressed: true },
};

export const LongLabelIsNameOnly: Story = {
	args: {
		icon: Maximize2,
		label: "Den Diagrammbereich auf die volle Fenstergröße erweitern",
	},
};

export const KeyboardPress: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		const button = within(canvasElement).getByRole("button", {
			name: "Show code",
		});
		await expect(button).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};
