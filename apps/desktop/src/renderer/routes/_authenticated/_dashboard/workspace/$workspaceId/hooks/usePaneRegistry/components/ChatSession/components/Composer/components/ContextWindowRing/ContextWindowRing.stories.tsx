import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PdevUsageContent } from "../PdevUsage/components/PdevUsageContent";
import { ContextWindowRing } from "./ContextWindowRing";

const NOW = new Date("2026-12-08T12:00:00Z");
const monthly = (spentUsd: number) => ({
	id: "monthly",
	label: "Monthly",
	usedPercent: Math.round((spentUsd / 20) * 100),
	resetsAt: new Date("2027-01-01T00:00:00Z"),
	spentUsd,
	limitUsd: 20,
});

const meta = {
	title: "Chat/ContextWindowRing",
	component: ContextWindowRing,
	args: {
		usage: { contextUsed: 84_000, contextSize: 1_000_000 },
		onCompact: fn(),
	},
	decorators: [
		(Story) => (
			<div className="flex h-96 w-80 items-end justify-end p-4">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByTestId("context-window-ring"));
		const page = within(canvasElement.ownerDocument.body);
		const compact = await page.findByText("Compact now");
		await waitFor(() => expect(compact).toBeVisible());
	},
} satisfies Meta<typeof ContextWindowRing>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Pdev: Story = {
	args: {
		children: (
			<PdevUsageContent costUsd={0.42} now={NOW} windows={[monthly(7)]} />
		),
	},
};

export const PdevNearLimit: Story = {
	args: {
		usage: { contextUsed: 820_000, contextSize: 1_000_000 },
		children: (
			<PdevUsageContent costUsd={3.1} now={NOW} windows={[monthly(19)]} />
		),
	},
};
