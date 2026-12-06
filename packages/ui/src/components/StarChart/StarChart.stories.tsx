import type { Meta, StoryObj } from "@storybook/react-vite";
import type { StarHistoryPoint } from "@superset/shared/github-stars";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { StarChart } from "./StarChart";

const DAY_MS = 86_400_000;
const FIRST_DAY = Date.UTC(2026, 0, 5);
const NOW = new Date(Date.UTC(2026, 4, 26, 12));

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
	args: { points: history(140), now: NOW },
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

const xAxisLabels = (chart: Element) =>
	Array.from(
		chart.querySelectorAll(
			".recharts-xAxis .recharts-cartesian-axis-tick-value",
		),
		(tick) => tick.textContent,
	);

const expectDistinctAxisLabels: Story["play"] = async ({ canvasElement }) => {
	await waitFor(() =>
		expect(
			canvasElement.querySelectorAll(
				".recharts-xAxis .recharts-cartesian-axis-tick-value",
			).length,
		).toBeGreaterThan(0),
	);
	for (const chart of canvasElement.querySelectorAll(".recharts-wrapper")) {
		const labels = xAxisLabels(chart);
		await expect(new Set(labels).size).toBe(labels.length);
	}
};

export const Weekly: Story = { play: expectDistinctAxisLabels };

export const Daily: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("radio", { name: "Day" }));
		await expect(await canvas.findByText("Stars gained per day")).toBeVisible();
	},
};

/** Days over more than a year: the axis keeps the day, so no two labels read the same. */
export const DailyOverMoreThanAYear: Story = {
	args: { points: history(380), now: new Date(FIRST_DAY + 380 * DAY_MS) },
	decorators: [
		(Story) => (
			<div className="w-[1600px]">
				<Story />
			</div>
		),
	],
	play: async (context) => {
		const canvas = within(context.canvasElement);
		await userEvent.click(canvas.getByRole("radio", { name: "Day" }));
		await canvas.findByText("Stars gained per day");
		await expectDistinctAxisLabels?.(context);
	},
};

/** Three weeks: the axis names days, so no two labels read the same. */
export const ShortHistory: Story = {
	args: { points: history(21) },
	play: expectDistinctAxisLabels,
};

export const NoStars: Story = { args: { points: [] } };

/** One day of data has stars but no line to draw. */
export const SinglePoint: Story = {
	args: { points: history(1) },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Not enough history in this range to draw a chart.",
			),
		).toBeVisible();
	},
};

export const NarrowWidth: Story = {
	decorators: [
		(Story) => (
			<div className="w-96">
				<Story />
			</div>
		),
	],
};
