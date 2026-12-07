import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Progress } from "./progress";

function indicator(canvasElement: HTMLElement) {
	return canvasElement.querySelector<HTMLElement>(
		'[data-slot="progress-indicator"]',
	);
}

const meta = {
	title: "UI/Progress",
	component: Progress,
	args: { "aria-label": "Cloud credits used", value: 42 },
	decorators: [
		(Story) => (
			<div className="w-96 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Progress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Partial: Story = {};

export const Empty: Story = { args: { value: 0 } };

export const Complete: Story = { args: { value: 100 } };

export const NoValue: Story = {
	args: { value: null },
	play: async ({ canvasElement }) => {
		await expect(indicator(canvasElement)).toHaveAttribute(
			"data-state",
			"indeterminate",
		);
		await expect(indicator(canvasElement)?.style.transform).toBe(
			"translateX(0%)",
		);
	},
};

export const CustomMax: Story = {
	args: { "aria-label": "Setup steps done", value: 3, max: 8 },
	play: async ({ canvasElement }) => {
		await expect(indicator(canvasElement)?.style.transform).toBe(
			"translateX(-62.5%)",
		);
	},
};

export const Thin: Story = { args: { className: "h-1" } };

export const WithLabel: Story = {
	args: { value: 68, "aria-label": undefined, "aria-labelledby": "setup-step" },
	render: (args) => (
		<div className="grid gap-2">
			<div className="flex justify-between text-sm">
				<span id="setup-step">Installing dependencies</span>
				<span className="text-muted-foreground tabular-nums">68%</span>
			</div>
			<Progress {...args} />
		</div>
	),
};
