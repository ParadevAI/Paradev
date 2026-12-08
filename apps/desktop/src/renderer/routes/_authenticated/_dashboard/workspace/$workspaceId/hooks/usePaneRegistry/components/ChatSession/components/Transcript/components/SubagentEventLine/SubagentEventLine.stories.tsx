import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import {
	LONG_SENTENCE,
	LONG_WORD,
	subagentCall,
} from "../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../ToolCallRow/storyChecks";
import { withNestedItems } from "../ToolCallRow/storyProviders";
import { SubagentEventLine } from "./SubagentEventLine";

const meta = {
	component: SubagentEventLine,
	decorators: [paneDecorator, withNestedItems([])],
	args: { item: subagentCall() },
} satisfies Meta<typeof SubagentEventLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = {};

export const RunningCanBackground: Story = {
	args: { item: subagentCall({ canBackground: true }) },
	globals: { locale: "en" },
	play: async ({ canvasElement }) => {
		await userEvent.tab();
		await userEvent.tab();
		await expect(
			within(canvasElement).getByRole("button", {
				name: "Move Billing reviewer to background",
			}),
		).toHaveFocus();
	},
};

/** No move button when the transcript cannot move work to the background. */
export const RunningNoBackgroundAction: Story = {
	args: { item: subagentCall({ canBackground: true }) },
	decorators: [withNestedItems([], { canMoveToBackground: false })],
};

export const Finished: Story = {
	args: { item: subagentCall({ subagentStatus: "idle", status: "completed" }) },
};

export const Failed: Story = {
	args: { item: subagentCall({ subagentStatus: "failed", status: "failed" }) },
};

export const Stopped: Story = {
	args: {
		item: subagentCall({ subagentStatus: "stopped", status: "canceled" }),
	},
};

/** An empty title falls back to "Subagent". */
export const NoTitle: Story = { args: { item: subagentCall({ title: "" }) } };

export const LongTitleNarrow: Story = {
	args: { item: subagentCall({ title: LONG_SENTENCE, canBackground: true }) },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const UnbrokenTitleNarrow: Story = {
	args: { item: subagentCall({ title: LONG_WORD, canBackground: true }) },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
