import type { Meta, StoryObj } from "@storybook/react-vite";
import { formatDateTime } from "@superset/i18n/format";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	freezeStoryTime,
	STORY_NOW_MS,
	STORY_TIME_MS,
} from "../../utils/messageRowStories";
import { MessageTime } from "./MessageTime";

const DAY_MS = 24 * 60 * 60 * 1000;

function timeOf(canvasElement: HTMLElement): HTMLElement {
	const time = canvasElement.querySelector("time");
	if (!time) throw new Error("No time element");
	return time;
}

const meta = {
	component: MessageTime,
	args: { atMs: STORY_TIME_MS },
	beforeEach: freezeStoryTime,
} satisfies Meta<typeof MessageTime>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sent today: the time of day. */
export const Today: Story = {
	play: async ({ canvasElement }) => {
		const time = timeOf(canvasElement);
		await expect(time.textContent).toBe(
			formatDateTime(STORY_TIME_MS, { hour: "numeric", minute: "2-digit" }),
		);
	},
};

/** Sent earlier this year: the date, with no year. */
export const EarlierThisYear: Story = {
	args: { atMs: STORY_NOW_MS - 40 * DAY_MS },
	play: async ({ canvasElement }) => {
		const time = timeOf(canvasElement);
		await expect(time.textContent).not.toMatch(/2026|:/);
	},
};

/** Sent in an earlier year: the date with its year. */
export const LastYear: Story = {
	args: { atMs: STORY_NOW_MS - 400 * DAY_MS },
	play: async ({ canvasElement }) => {
		const time = timeOf(canvasElement);
		await expect(time.textContent).toMatch(/2025/);
	},
};

/** The full date and time shows in a tooltip on hover. */
export const FullDateTooltip: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.hover(timeOf(canvasElement));
		await waitFor(() =>
			expect(within(document.body).getByRole("tooltip").textContent).toMatch(
				/2026/,
			),
		);
	},
};
