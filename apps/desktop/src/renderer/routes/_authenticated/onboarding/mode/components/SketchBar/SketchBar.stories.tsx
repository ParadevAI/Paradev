import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { SketchBar } from "./SketchBar";

const meta = {
	component: SketchBar,
	decorators: [
		(Story) => (
			<div data-testid="frame" className="w-60">
				<Story />
			</div>
		),
	],
	args: { width: "64%" },
} satisfies Meta<typeof SketchBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const bar = (canvasElement: HTMLElement) =>
	within(canvasElement).getByTestId("frame").firstElementChild as HTMLElement;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const element = bar(canvasElement);
		await expect(element).toHaveClass("bg-foreground/15");
		await expect(element.getBoundingClientRect().width).toBeCloseTo(
			240 * 0.64,
			0,
		);
	},
};

export const Highlighted: Story = {
	args: { width: "58%", className: "bg-foreground/50" },
	play: async ({ canvasElement }) => {
		await expect(bar(canvasElement)).toHaveClass("bg-foreground/50");
	},
};

export const ThinDiffLine: Story = {
	args: { width: "52%", className: "h-1 bg-destructive/60" },
	play: async ({ canvasElement }) => {
		const element = bar(canvasElement);
		await expect(element).toHaveClass("bg-destructive/60");
		await expect(element.getBoundingClientRect().height).toBe(4);
	},
};
