import type { Meta, StoryObj } from "@storybook/react-vite";
import { PinIcon, WrapTextIcon } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Toggle } from "./toggle";

const meta = {
	title: "UI/Toggle",
	component: Toggle,
	args: {
		"aria-label": "Wrap long lines",
		children: <WrapTextIcon />,
		onPressedChange: fn(),
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Toggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Pressed: Story = { args: { defaultPressed: true } };

export const Outline: Story = { args: { variant: "outline" } };

export const OutlinePressed: Story = {
	args: { variant: "outline", defaultPressed: true },
};

export const Small: Story = { args: { size: "sm", variant: "outline" } };

export const Large: Story = { args: { size: "lg", variant: "outline" } };

export const WithText: Story = {
	args: {
		variant: "outline",
		"aria-label": undefined,
		children: (
			<>
				<PinIcon />
				Pin workspace
			</>
		),
	},
};

export const Disabled: Story = { args: { disabled: true } };

export const Click: Story = {
	play: async ({ canvasElement, args }) => {
		const toggle = within(canvasElement).getByRole("button");
		await userEvent.click(toggle);
		await expect(toggle).toHaveAttribute("aria-pressed", "true");
		await expect(args.onPressedChange).toHaveBeenCalledWith(true);
	},
};
