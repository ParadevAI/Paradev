import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, within } from "storybook/test";
import { LeaderboardOptInPrompt } from "./LeaderboardOptInPrompt";

const meta = {
	component: LeaderboardOptInPrompt,
	args: {
		hostUrl: null,
		join: fn(async () => true),
		joining: false,
		localTokens: 185_900_000,
		localTokensLoading: false,
		participants: 4_812,
		collapsed: false,
		onToggleCollapsed: fn(),
	},
	decorators: [
		(Story, { parameters }) => (
			<div data-testid="frame" style={{ width: parameters.paneWidth ?? 880 }}>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof LeaderboardOptInPrompt>;

export default meta;
type Story = StoryObj<typeof meta>;

const frameOf = (canvasElement: HTMLElement) =>
	within(canvasElement).getByTestId("frame");

export const Typical: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("185.9M")).toBeVisible();
		await expect(canvas.getByText("of 4,812")).toBeVisible();
		expectSoundLayout(frameOf(canvasElement));
	},
};

export const TokensLoading: Story = {
	args: { localTokens: null, localTokensLoading: true },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByText("—")).toBeNull();
	},
};

export const NoBoardStats: Story = {
	args: { localTokens: null, participants: null },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("—")).toBeVisible();
		await expect(
			canvas.getByText(/See where your last 30 days land/),
		).toBeVisible();
	},
};

export const Collapsed: Story = {
	args: { collapsed: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText("Your tokens")).toBeNull();
		await expect(
			canvas.getByRole("button", { name: "Reveal my rank" }),
		).toBeVisible();
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 420 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const reveal = canvas.getByRole("button", { name: "Reveal my rank" });
		await expect(reveal.scrollWidth).toBeLessThanOrEqual(reveal.clientWidth);
		expectSoundLayout(frameOf(canvasElement));
	},
};
