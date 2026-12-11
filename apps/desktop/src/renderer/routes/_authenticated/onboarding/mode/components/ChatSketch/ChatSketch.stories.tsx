import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { ChatSketch } from "./ChatSketch";

const meta = {
	component: ChatSketch,
	decorators: [
		(Story) => (
			<div className="flex h-44 w-80 flex-col overflow-hidden rounded-t-lg border border-border border-b-0 bg-background">
				<Story />
			</div>
		),
	],
	args: { active: true },
} satisfies Meta<typeof ChatSketch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("+21")).toHaveClass("text-success");
		await expect(canvas.getByText("−8")).toHaveClass("text-destructive");
		const icon = canvasElement.querySelector("img");
		await expect(icon).not.toHaveClass("grayscale");
		await waitFor(() =>
			expect(
				getComputedStyle(icon?.closest("[style]") as HTMLElement).opacity,
			).toBe("1"),
		);
	},
};

export const Inactive: Story = {
	args: { active: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("session.ts")).toHaveClass(
			"text-foreground/35",
		);
		await expect(canvas.getByText("+21")).toHaveClass("text-foreground/30");
		await expect(canvasElement.querySelector("img")).toHaveClass("grayscale");
	},
};
