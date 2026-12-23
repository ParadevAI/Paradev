import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { SearchResultsBanner } from "./SearchResultsBanner";

const meta = {
	component: SearchResultsBanner,
	args: { query: "archive", matchCount: 1, onClear: fn() },
} satisfies Meta<typeof SearchResultsBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneMatch: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("1 result for “archive”"),
		).toBeVisible();
	},
};

export const MultipleMatches: Story = {
	args: { query: "worktree", matchCount: 3 },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("3 results for “worktree”"),
		).toBeVisible();
	},
};

export const NoMatches: Story = {
	args: { query: "archive policy", matchCount: 0 },
};
