import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Reasoning } from "@superset/chat/protocol";
import { expect, userEvent, within } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	MessageRowStoryHost,
	NARROW_PANE_PX,
	Pane,
	STORY_TIME_MS,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { ReasoningRow } from "./ReasoningRow";

function reasoning(done: boolean): Reasoning {
	return {
		id: "reasoning-1",
		kind: "reasoning",
		text: "",
		startedAtMs: STORY_TIME_MS,
		...(done ? { completedAtMs: STORY_TIME_MS + 6000 } : {}),
	};
}

const THOUGHT = `The user wants the postcode error to clear as soon as the value is fixed.

The form runs \`validateAddress\` on blur and again on submit. The submit handler reads the value from a ref that is only updated on blur, so it sees the old postcode.

1. Read the value from form state instead of the ref.
2. Remove the second check.`;

const LONG_SUMMARY = `I need to check every place where the checkout form reads the postcode, because the bug report says the error stays after the value is corrected, and that can only happen when one of the readers holds a stale copy of the value that was entered before the fix was typed in.

Then fix it.`;

const LONG_WORD = `packages/host-service/src/router/workspaces/archive/archiveWorkspaceAndRemoveWorktreeFromDiskWithoutWaitingForTheWatcher.ts

That file decides it.`;

const meta = {
	component: ReasoningRow,
	args: { item: reasoning(true), text: THOUGHT },
	decorators: [
		(Story, { parameters }) => (
			<MessageRowStoryHost>
				<Pane width={parameters.paneWidth ?? 640}>
					<Story />
				</Pane>
			</MessageRowStoryHost>
		),
	],
} satisfies Meta<typeof ReasoningRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No words yet: a shimmering "Thinking...". */
export const Thinking: Story = { args: { item: reasoning(false), text: "" } };

/** Words arrive: the first paragraph, breathing. */
export const Streaming: Story = { args: { item: reasoning(false) } };

export const Collapsed: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole("button")).toHaveAttribute(
			"aria-expanded",
			"false",
		);
	},
};

/** The whole thought opens from the keyboard. */
export const Expanded: Story = {
	play: async ({ canvasElement }) => {
		within(canvasElement).getByRole("button").focus();
		await userEvent.keyboard("{Enter}");
		await expect(
			await within(canvasElement).findByText(/Remove the second check/),
		).toBeVisible();
	},
};

/** A thought that is only a code block has no summary to show. */
export const CodeOnly: Story = {
	args: { text: "```ts\nconst postcode = form.getValues('postcode');\n```" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Thought for a few seconds"),
		).toBeVisible();
	},
};

/** A finished thought with no text renders nothing. */
export const EmptyDone: Story = {
	args: { text: "   " },
	play: async ({ canvasElement }) => {
		await expect(storyPane(canvasElement).childElementCount).toBe(0);
	},
};

export const LongSummaryNarrow: Story = {
	args: { text: LONG_SUMMARY },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const LongWordExpandedNarrow: Story = {
	args: { text: LONG_WORD },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await within(canvasElement).findByText("That file decides it.");
		expectNoPageScroll();
	},
};

export const ExpandedWide: Story = {
	parameters: { paneWidth: WIDE_PANE_PX },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
	},
};
