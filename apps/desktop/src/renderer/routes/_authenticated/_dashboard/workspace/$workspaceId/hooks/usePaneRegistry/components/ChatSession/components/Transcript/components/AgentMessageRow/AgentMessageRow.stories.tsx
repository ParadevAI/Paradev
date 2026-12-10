import type { Meta, StoryObj } from "@storybook/react-vite";
import type { AgentMessage } from "@superset/chat/protocol";
import { expect, fn, within } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	freezeStoryTime,
	IMAGE_HOST,
	MessageRowStoryHost,
	NARROW_PANE_PX,
	Pane,
	STORY_TIME_MS,
	STORY_WORKSPACE_ID,
	storyPane,
	tabTo,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { AgentMessageRow } from "./AgentMessageRow";

const REPLY = `The postcode error stays because the submit handler reads a stale ref.

I changed \`AddressForm.tsx\` to read the value from form state:

\`\`\`tsx
const postcode = form.getValues("postcode");
\`\`\`

| Check | Before | After |
| --- | --- | --- |
| Blur | runs | runs |
| Submit | stale value | current value |

Run \`bun test src/checkout\` to see the new test pass.`;

const LONG_PARAGRAPH = Array.from(
	{ length: 6 },
	() =>
		"The checkout flow keeps the address in three places, the form state, a ref used by the submit handler and a cached copy in the order summary, and each one is updated at a different time.",
).join(" ");

const LONG_WORD = `The crash comes from /Users/dev/workplace/monorepo/apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/settings/agents/claude/AgentSettingsPageWithAVeryLongNameThatDoesNotBreak.tsx and from https://example.com/a/really/long/link/that/keeps/going/and/going/without/any/space/inside/it/at/all?query=one&other=two.`;

function reply(overrides: Partial<AgentMessage> = {}): AgentMessage {
	return {
		id: "reply-1",
		kind: "agent_message",
		text: REPLY,
		startedAtMs: STORY_TIME_MS,
		completedAtMs: STORY_TIME_MS + 42_000,
		model: "claude-opus-4-5",
		...overrides,
	};
}

const meta = {
	component: AgentMessageRow,
	args: { item: reply(), text: REPLY, lastReply: true },
	beforeEach: freezeStoryTime,
	decorators: [
		(Story, { parameters }) => (
			<MessageRowStoryHost
				actions={{ workspaceId: STORY_WORKSPACE_ID }}
				answers={IMAGE_HOST}
			>
				<Pane width={parameters.paneWidth ?? 640}>
					<Story />
				</Pane>
			</MessageRowStoryHost>
		),
	],
} satisfies Meta<typeof AgentMessageRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The last reply of a turn has a footer, reached by keyboard. */
export const LastReply: Story = {
	args: { onFork: fn() },
	play: async ({ canvasElement }) => {
		await tabTo(
			within(canvasElement).getByRole("button", { name: "Copy message" }),
		);
	},
};

/** A reply before the last one has no footer. */
export const EarlierReply: Story = {
	args: { lastReply: false },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: "Copy message" }),
		).toBeNull();
	},
};

/** Still streaming: no footer yet. */
export const Streaming: Story = {
	args: {
		item: reply({ completedAtMs: undefined }),
		text: "The postcode error stays because the submit handler",
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", { name: "Copy message" }),
		).toBeNull();
	},
};

export const Empty: Story = { args: { item: reply({ text: "" }), text: "" } };

export const WithImages: Story = {
	args: {
		text: "Here is the page before and after the fix.",
		item: reply({
			attachments: [
				{
					type: "image",
					path: "screenshots/checkout.png",
					mimeType: "image/svg+xml",
				},
				{
					type: "image",
					path: "screenshots/diagram.png",
					mimeType: "image/svg+xml",
				},
				{ type: "audio", path: "notes/summary.m4a" },
			],
		}),
	},
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", {
			name: "Preview checkout.png",
		});
	},
};

export const LongParagraphNarrow: Story = {
	args: { text: LONG_PARAGRAPH, item: reply({ text: LONG_PARAGRAPH }) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const LongWordNarrow: Story = {
	args: { text: LONG_WORD, item: reply({ text: LONG_WORD }) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const MarkdownNarrow: Story = {
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const MarkdownWide: Story = {
	args: { onFork: fn() },
	parameters: { paneWidth: WIDE_PANE_PX },
};
