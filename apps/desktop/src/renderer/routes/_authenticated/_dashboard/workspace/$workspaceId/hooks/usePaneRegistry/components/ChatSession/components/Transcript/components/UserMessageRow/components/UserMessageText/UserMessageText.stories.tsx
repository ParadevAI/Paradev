import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { splitByElements } from "../../../../../../utils/messageElements";
import {
	expectContentInside,
	expectNoPageScroll,
	MessageRowStoryHost,
	NARROW_PANE_PX,
	Pane,
	STORY_WORKSPACE_ID,
	storyPane,
	WIDE_PANE_PX,
} from "../../../../utils/messageRowStories";
import {
	COMMANDS,
	LONG_TEXT,
	LONG_WORD,
	MARKDOWN_TEXT,
	PR_URL,
	SHORT_TEXT,
	WORKSPACE_URL,
} from "../../fixtures";
import { textElementsFromText } from "../../utils/textElementsFromText";
import { UserMessageText } from "./UserMessageText";

function segments(text: string) {
	return splitByElements(text, textElementsFromText(text, COMMANDS));
}

const FILE_MENTION = "Open src/checkout/AddressForm.tsx please";
const MENTION_START = FILE_MENTION.indexOf("src/");
const MENTION_END = MENTION_START + "src/checkout/AddressForm.tsx".length;

const meta = {
	component: UserMessageText,
	args: { segments: segments(SHORT_TEXT), commands: COMMANDS },
	decorators: [
		(Story, { parameters }) => (
			<MessageRowStoryHost actions={{ workspaceId: STORY_WORKSPACE_ID }}>
				<Pane width={parameters.paneWidth ?? 640}>
					<div className="break-words text-sm">
						<Story />
					</div>
				</Pane>
			</MessageRowStoryHost>
		),
	],
} satisfies Meta<typeof UserMessageText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const Markdown: Story = {
	args: { segments: segments(MARKDOWN_TEXT) },
	play: async ({ canvasElement }) => {
		await expect(canvasElement.querySelectorAll("li")).toHaveLength(3);
	},
};

/** Text that only looks like markdown stays as typed. */
export const TypedMarkers: Story = {
	args: { segments: segments("call __init__ with *args, **kwargs") },
	play: async ({ canvasElement }) => {
		const text = storyPane(canvasElement).textContent;
		await expect(text).toContain("__init__");
		await expect(text).toContain("**kwargs");
	},
};

export const Links: Story = {
	args: {
		segments: segments(
			`See ${PR_URL}, ${WORKSPACE_URL} and https://example.com/docs/checkout`,
		),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("acme/storefront#1287"),
		).toBeVisible();
	},
};

export const SlashCommand: Story = {
	args: { segments: segments("/review the address form") },
};

export const FileMention: Story = {
	args: {
		segments: splitByElements(FILE_MENTION, [
			{
				byteRange: { start: MENTION_START, end: MENTION_END },
				elementKind: "file_mention",
			},
		]),
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("AddressForm.tsx"),
		).toBeVisible();
	},
};

export const Empty: Story = { args: { segments: [] } };

export const LongTextNarrow: Story = {
	args: { segments: segments(LONG_TEXT) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const LongWordNarrow: Story = {
	args: { segments: segments(LONG_WORD) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const ManyChipsNarrow: Story = {
	args: {
		segments: segments(
			Array.from(
				{ length: 6 },
				(_, index) => `https://github.com/acme/storefront/pull/${1280 + index}`,
			).join(" "),
		),
	},
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

export const LongTextWide: Story = {
	args: { segments: segments(LONG_TEXT) },
	parameters: { paneWidth: WIDE_PANE_PX },
};
