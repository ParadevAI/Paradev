import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { TerminalSketch } from "./TerminalSketch";

const meta = {
	component: TerminalSketch,
	decorators: [
		(Story) => (
			<div className="flex h-44 w-80 flex-col overflow-hidden rounded-t-lg border border-border border-b-0 bg-background">
				<Story />
			</div>
		),
	],
	args: { active: true },
} satisfies Meta<typeof TerminalSketch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Claude Code")).toHaveClass(
			"text-foreground/85",
		);
		const passed = canvas.getByText("✓ 12 passed");
		await expect(passed).toHaveClass("text-success");
		await waitFor(() =>
			expect(
				getComputedStyle(passed.closest("[style]") as HTMLElement).opacity,
			).toBe("1"),
		);
	},
};

export const Inactive: Story = {
	args: { active: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Claude Code")).toHaveClass(
			"text-foreground/35",
		);
		await expect(canvas.getByText("✓ 12 passed")).toHaveClass(
			"text-foreground/30",
		);
	},
};
