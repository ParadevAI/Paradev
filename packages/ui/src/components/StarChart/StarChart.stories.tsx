import type { Meta, StoryObj } from "@storybook/react-vite";
import type { StarHistoryPoint } from "@superset/shared/github-stars";
import { expect, userEvent, within } from "storybook/test";
import { StarChart } from "./StarChart";

const DAY_MS = 86_400_000;
const FIRST_DAY = Date.UTC(2026, 0, 5);

function history(days: number): StarHistoryPoint[] {
	let stars = 1840;
	return Array.from({ length: days }, (_, day) => {
		const launchSpike = day >= 60 && day < 67 ? 140 - (day - 60) * 18 : 0;
		stars += 9 + ((day * 7) % 11) + launchSpike;
		return {
			date: new Date(FIRST_DAY + day * DAY_MS).toISOString().slice(0, 10),
			stars,
		};
	});
}

const meta = {
	title: "Star chart",
	component: StarChart,
	args: { points: history(140) },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof StarChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Weekly: Story = {};

export const Daily: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("radio", { name: "Day" }));
		await expect(await canvas.findByText("Stars gained per day")).toBeVisible();
	},
};

export const ShortHistory: Story = { args: { points: history(21) } };

export const NoStars: Story = { args: { points: [] } };

export const SinglePoint: Story = { args: { points: history(1) } };

export const NarrowWidth: Story = {
	decorators: [
		(Story) => (
			<div className="w-96">
				<Story />
			</div>
		),
	],
};
