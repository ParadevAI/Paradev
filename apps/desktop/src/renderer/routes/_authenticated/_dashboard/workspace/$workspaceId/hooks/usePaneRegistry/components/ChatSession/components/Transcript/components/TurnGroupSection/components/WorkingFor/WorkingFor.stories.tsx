import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { freezeNow, STORY_NOW_MS } from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../ToolCallRow/storyChecks";
import { WorkingFor } from "./WorkingFor";

const meta = {
	component: WorkingFor,
	decorators: [paneDecorator],
	beforeEach: () => freezeNow(),
	args: { startedAtMs: STORY_NOW_MS - 8_000 },
} satisfies Meta<typeof WorkingFor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WorkingSeconds: Story = {};

export const WorkingMinutes: Story = {
	args: { startedAtMs: STORY_NOW_MS - 754_000 },
};

export const WorkedSeconds: Story = {
	args: { completedAtMs: STORY_NOW_MS - 2_000 },
};

export const WorkedMinutes: Story = {
	args: { startedAtMs: STORY_NOW_MS - 3_754_000, completedAtMs: STORY_NOW_MS },
};

export const ThinkingBeforeFirstStep: Story = {
	args: {
		startedAtMs: STORY_NOW_MS - 66_000,
		thinkingSinceMs: STORY_NOW_MS - 66_000,
	},
};

export const ThinkingBetweenSteps: Story = {
	args: {
		startedAtMs: STORY_NOW_MS - 237_000,
		thinkingSinceMs: STORY_NOW_MS - 117_000,
	},
};

export const WaitingForInput: Story = { args: { inputState: "waiting" } };

export const InputRequested: Story = {
	args: { inputState: "requested" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Input requested · Working for 8s"),
		).toBeVisible();
		await expect(canvas.getByRole("status")).toHaveTextContent(
			"Input requested",
		);
	},
};

export const WaitingOnBackground: Story = { args: { background: true } };

export const StoppedSeconds: Story = {
	args: { completedAtMs: STORY_NOW_MS - 2_000, stopped: true },
};

export const StoppedMinutes: Story = {
	args: {
		startedAtMs: STORY_NOW_MS - 190_000,
		completedAtMs: STORY_NOW_MS,
		stopped: true,
	},
};

/** A settled turn that took no time shows no line. */
export const ZeroSecondsHidden: Story = {
	args: { startedAtMs: STORY_NOW_MS, completedAtMs: STORY_NOW_MS },
};

export const ToggleCollapsed: Story = {
	args: {
		completedAtMs: STORY_NOW_MS,
		expanded: false,
		onToggle: fn(),
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		const button = within(canvasElement).getByRole("button");
		await expect(button).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onToggle).toHaveBeenCalledTimes(1);
	},
};

export const ToggleExpanded: Story = {
	args: { completedAtMs: STORY_NOW_MS, expanded: true, onToggle: fn() },
};

export const LabelOverrideNarrow: Story = {
	args: {
		completedAtMs: STORY_NOW_MS,
		label:
			"Worked on the billing service, the cart, the invoice scheduler and their tests for a long time",
		onToggle: fn(),
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
