import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Slider } from "./slider";

const meta = {
	title: "UI/Slider",
	component: Slider,
	args: {
		defaultValue: [14],
		min: 10,
		max: 24,
		step: 1,
		"aria-label": "Terminal font size",
		onValueChange: fn(),
	},
	decorators: [
		(Story) => (
			<div className="w-96 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Slider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("slider", { name: "Terminal font size" }),
		).toBeInTheDocument();
	},
};

export const Range: Story = {
	args: {
		defaultValue: [20, 80],
		min: 0,
		max: 200,
		step: 5,
		"aria-label": "Monthly cloud spend alert range",
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("slider", { name: "Minimum" }),
		).toBeInTheDocument();
		await expect(
			canvas.getByRole("slider", { name: "Maximum" }),
		).toBeInTheDocument();
	},
};

const STEP_MARKS = [25, 50, 75];

export const StepMarks: Story = {
	args: {
		defaultValue: [50],
		min: 0,
		max: 100,
		step: 25,
		"aria-label": "Agent reasoning effort",
		children: STEP_MARKS.map((mark) => (
			<span
				key={mark}
				className="absolute top-0 h-full w-px bg-background"
				style={{ left: `${mark}%` }}
			/>
		)),
	},
};

export const CustomColors: Story = {
	args: {
		defaultValue: [18],
		trackClassName: "h-2 bg-emerald-500/20",
		rangeClassName: "bg-emerald-500",
		thumbClassName: "size-5 border-emerald-500",
	},
};

export const Vertical: Story = {
	args: { orientation: "vertical", defaultValue: [16] },
	decorators: [
		(Story) => (
			<div className="h-56">
				<Story />
			</div>
		),
	],
};

export const Disabled: Story = { args: { disabled: true } };

export const Keyboard: Story = {
	play: async ({ canvasElement, args }) => {
		const thumb = within(canvasElement).getByRole("slider");
		thumb.focus();
		await userEvent.keyboard("{ArrowRight}{ArrowRight}");
		await expect(thumb).toHaveAttribute("aria-valuenow", "16");
		await expect(args.onValueChange).toHaveBeenLastCalledWith([16]);
	},
};
