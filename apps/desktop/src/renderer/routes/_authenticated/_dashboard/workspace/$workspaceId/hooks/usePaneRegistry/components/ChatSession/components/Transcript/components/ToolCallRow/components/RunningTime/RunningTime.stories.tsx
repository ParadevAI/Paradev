import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeNow, STORY_NOW_MS } from "../../fixtures";
import { RunningTime } from "./RunningTime";

const meta = {
	component: RunningTime,
	beforeEach: () => freezeNow(),
	args: { startedAtMs: STORY_NOW_MS - 7_000 },
} satisfies Meta<typeof RunningTime>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Seconds: Story = {};

export const Minutes: Story = { args: { startedAtMs: STORY_NOW_MS - 754_000 } };

export const Hours: Story = { args: { startedAtMs: STORY_NOW_MS - 7_384_000 } };

/** A start time after the clock, as after a clock change, shows zero. */
export const StartInFuture: Story = {
	args: { startedAtMs: STORY_NOW_MS + 60_000 },
};
