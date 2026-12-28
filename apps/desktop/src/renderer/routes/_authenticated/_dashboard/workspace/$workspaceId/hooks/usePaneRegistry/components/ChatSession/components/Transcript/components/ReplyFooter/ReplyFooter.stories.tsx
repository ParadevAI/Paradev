import type { Meta, StoryObj } from "@storybook/react-vite";
import type { AgentMessage } from "@superset/chat/protocol";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	freezeStoryTime,
	NARROW_PANE_PX,
	Pane,
	STORY_TIME_MS,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { ReplyFooter } from "./ReplyFooter";

function reply(model?: string): AgentMessage {
	return {
		id: "reply-1",
		kind: "agent_message",
		text: "Done.",
		startedAtMs: STORY_TIME_MS,
		completedAtMs: STORY_TIME_MS + 42_000,
		...(model ? { model } : {}),
	};
}

const meta = {
	component: ReplyFooter,
	args: {
		item: reply("claude-opus-4-5"),
		text: "Done.",
	},
	beforeEach: freezeStoryTime,
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 640}>
				<Story />
			</Pane>
		),
	],
} satisfies Meta<typeof ReplyFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CopyOnly: Story = {};

export const NoModel: Story = { args: { item: reply() } };

export const PartialResponse: Story = {
	args: { partial: true, text: "I found two failing cases." },
};

export const CopyByKeyboard: Story = {
	play: async ({ canvasElement }) => {
		const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue(
			undefined,
		);
		await userEvent.tab();
		const button = within(canvasElement).getByRole("button", {
			name: "Copy response",
		});
		await expect(button).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await waitFor(() => expect(button).toHaveAccessibleName("Copied"));
		await expect(write).toHaveBeenCalledWith("Done.");
		await expect(button).toHaveFocus();
	},
};

export const BranchMenu: Story = {
	args: { onFork: fn() },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Branch this conversation",
			}),
		);
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() => expect(menu).toBeVisible());
		await userEvent.click(within(menu).getByText("Branch in a new worktree"));
		await expect(args.onFork).toHaveBeenCalledWith("worktree");
	},
};

/** No project to cut a worktree from: only the in-workspace branch. */
export const BranchMenuWithoutWorktree: Story = {
	args: { onFork: fn(), canForkToWorktree: false },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Branch this conversation",
			}),
		);
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() => expect(menu).toBeVisible());
		await expect(within(menu).getAllByRole("menuitem")).toHaveLength(1);
	},
};

export const LongModelNarrow: Story = {
	args: {
		onFork: fn(),
		item: reply(
			"us.anthropic.claude-opus-4-5-20251101-v1:0-with-a-provider-suffix-that-is-long",
		),
	},
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const Wide: Story = {
	args: { onFork: fn() },
	parameters: { paneWidth: WIDE_PANE_PX },
};
