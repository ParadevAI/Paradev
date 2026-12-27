import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, fn, userEvent, within } from "storybook/test";
import { EventCard } from "./EventCard";
import { eventMessage, NOW, PR_OPENED, STATE } from "./fixtures";

const meta = {
	component: EventCard,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<div className="w-[720px] bg-background py-4">
				<Story />
			</div>
		),
	],
	args: { state: STATE, message: PR_OPENED, onTalk: fn() },
} satisfies Meta<typeof EventCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Working on it")).toBeVisible();
		await expect(canvas.getByText("GitHub · PR review")).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: "Talk about this" }),
		);
		await expect(args.onTalk).toHaveBeenCalledWith(PR_OPENED);
	},
};

export const Told: Story = {
	args: {
		message: {
			...PR_OPENED,
			eventStatus: "told",
			eventNote:
				"The deploy script deletes the cache: it needs a review before Friday",
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Told the chat"),
		).toBeVisible();
	},
};

export const Did: Story = {
	args: {
		message: {
			...PR_OPENED,
			eventStatus: "did",
			eventNote: "Left a review: two small fixes",
		},
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Handled")).toBeVisible();
	},
};

export const Skipped: Story = {
	args: {
		message: {
			...PR_OPENED,
			eventStatus: "skipped",
			eventNote: "A dependency bump, nothing to review",
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Nothing needed"),
		).toBeVisible();
	},
};

export const Failed: Story = {
	args: {
		message: {
			...PR_OPENED,
			eventStatus: "failed",
			eventNote: "It took too long.",
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Could not finish")).toBeVisible();
		await expect(canvas.getByText("It took too long.")).toBeVisible();
	},
};

export const NoLink: Story = {
	args: {
		message: eventMessage("digest", 0, {
			source: "schedule",
			automationName: "Morning digest",
			title: "Morning digest",
			url: null,
			status: "did",
			note: "Posted the digest of yesterday's tickets",
		}),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("link")).toBeNull();
		await expect(canvas.getByText("Schedule · Morning digest")).toBeVisible();
	},
};
