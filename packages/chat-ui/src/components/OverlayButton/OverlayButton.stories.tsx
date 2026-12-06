import type { Meta, StoryObj } from "@storybook/react-vite";
import { Minus, Plus, X } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { OverlayButton } from "./OverlayButton";

const meta = {
	title: "Chat/OverlayButton",
	component: OverlayButton,
	args: {
		"aria-label": "Close",
		children: <X className="size-4" />,
		onClick: fn(),
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-48 items-start justify-end gap-2 bg-black/85 p-8">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof OverlayButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Icon: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Close" }),
		);
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	},
};

export const TextLabel: Story = {
	args: {
		"aria-label": undefined,
		className: "px-3 text-xs tabular-nums",
		children: (
			<>
				<span className="sr-only">Reset zoom </span>
				125%
			</>
		),
	},
};

export const Disabled: Story = {
	args: {
		"aria-label": "Zoom out",
		disabled: true,
		children: <Minus className="size-4" />,
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Zoom out" }),
		).toBeDisabled();
	},
};

export const ZoomControls: Story = {
	render: (args) => (
		<>
			<OverlayButton aria-label="Zoom out" disabled onClick={args.onClick}>
				<Minus className="size-4" />
			</OverlayButton>
			<OverlayButton
				className="px-3 text-xs tabular-nums"
				onClick={args.onClick}
			>
				<span className="sr-only">Reset zoom </span>
				25%
			</OverlayButton>
			<OverlayButton aria-label="Zoom in" onClick={args.onClick}>
				<Plus className="size-4" />
			</OverlayButton>
			<OverlayButton aria-label="Close" onClick={args.onClick}>
				<X className="size-4" />
			</OverlayButton>
		</>
	),
};
