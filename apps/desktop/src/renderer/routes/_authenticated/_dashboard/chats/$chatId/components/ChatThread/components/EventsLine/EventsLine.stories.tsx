import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { EventsLine } from "./EventsLine";

const meta = {
	component: EventsLine,
	decorators: [
		(Story) => (
			<div className="w-[720px] bg-background py-4">
				<Story />
			</div>
		),
	],
	args: { count: 3, handling: 3, outcome: null },
} satisfies Meta<typeof EventsLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Handling: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Handling 3 new events…"),
		).toBeVisible();
	},
};

export const PartlyHandled: Story = {
	args: { count: 5, handling: 2 },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("3 events handled · handling 2 more…"),
		).toBeVisible();
	},
};

export const Handled: Story = {
	args: { handling: 0 },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("3 events handled"),
		).toBeVisible();
	},
};

export const HandledWithOutcome: Story = {
	args: {
		count: 1,
		handling: 0,
		outcome:
			"Moved “Fix the login redirect” to In review and told Maya the PR is up.",
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("1 event handled")).toBeVisible();
		await expect(canvas.getByText(/told Maya the PR is up/)).toBeVisible();
		await expect(canvas.getByText(/told Maya the PR is up/)).toHaveAttribute(
			"title",
			"Moved “Fix the login redirect” to In review and told Maya the PR is up.",
		);
	},
};
