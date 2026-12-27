import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, within } from "storybook/test";
import { LeaderboardRank } from "./LeaderboardRank";

const MEMBERSHIP = {
	handle: "kiet",
	visibility: "public" as const,
	lastPublishedAt: null,
	period: "30d" as const,
	range: { from: "2026-11-05", to: "2026-12-04" },
	tokens: "185900000",
	usd: "437",
	sessions: 212,
	approximate: false,
	rank: 128,
	total: 4_812,
};

const meta = {
	component: LeaderboardRank,
	args: {
		membership: MEMBERSHIP,
		neighbors: [
			{ rank: 127, tokens: "190400000", tier: 2 },
			{ rank: 128, tokens: "185900000", tier: 2 },
			{ rank: 129, tokens: "181000000", tier: 1 },
		],
		collapsed: false,
		onToggleCollapsed: fn(),
		onManage: fn(),
	},
	decorators: [
		(Story, { parameters }) => (
			<div data-testid="frame" style={{ width: parameters.paneWidth ?? 880 }}>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof LeaderboardRank>;

export default meta;
type Story = StoryObj<typeof meta>;

const frameOf = (canvasElement: HTMLElement) =>
	within(canvasElement).getByTestId("frame");

export const Ranked: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("4.5M to pass #127")).toBeVisible();
		await expect(canvas.getByText("4.9M behind you")).toBeVisible();
		expectSoundLayout(frameOf(canvasElement));
	},
};

export const NotRankedYet: Story = {
	args: { membership: { ...MEMBERSHIP, tokens: "0" }, neighbors: null },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"You're on the leaderboard, but not ranked yet",
			),
		).toBeVisible();
	},
};

export const TopOfBoard: Story = {
	args: {
		membership: { ...MEMBERSHIP, rank: 1, tokens: "9800000000" },
		neighbors: [
			{ rank: 1, tokens: "9800000000", tier: 3 },
			{ rank: 2, tokens: "9700000000", tier: 3 },
		],
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("100.0M behind you"),
		).toBeVisible();
	},
};

export const LongHandleNarrow: Story = {
	args: {
		membership: {
			...MEMBERSHIP,
			handle: "a-very-long-public-handle-for-the-leaderboard-profile",
			rank: 12_345,
			total: 123_456,
		},
		neighbors: [
			{ rank: 12_344, tokens: "190400000", tier: 2 },
			{ rank: 12_345, tokens: "185900000", tier: 2 },
			{ rank: 12_346, tokens: "181000000", tier: 1 },
		],
	},
	parameters: { paneWidth: 420 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const open = canvas.getByRole("link", { name: /Open leaderboard/ });
		await expect(open.scrollWidth).toBeLessThanOrEqual(open.clientWidth);
		expectSoundLayout(frameOf(canvasElement));
	},
};
