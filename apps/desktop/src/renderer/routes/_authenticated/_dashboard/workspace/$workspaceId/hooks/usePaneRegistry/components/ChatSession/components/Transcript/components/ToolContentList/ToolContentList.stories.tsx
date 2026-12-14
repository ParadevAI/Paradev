import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	diffContent,
	LONG_DIR_PATH,
	LONG_PATH,
	LONG_SENTENCE,
	LONG_WORD,
	longTerminalContent,
	terminalContent,
} from "../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../ToolCallRow/storyChecks";
import { ToolContentList } from "./ToolContentList";

const meta = {
	component: ToolContentList,
	decorators: [
		(Story) => (
			<div className="flex flex-col gap-2">
				<Story />
			</div>
		),
		paneDecorator,
	],
	args: {
		itemId: "tool-1",
		items: [
			{
				type: "text",
				text: "Updated the cart total to count quantity and tax.",
			},
			terminalContent(),
			diffContent(),
		],
	},
} satisfies Meta<typeof ToolContentList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Mixed: Story = {};

export const Streaming: Story = {
	args: {
		streaming: true,
		items: [terminalContent({ exitCode: undefined, output: " 4 pass" })],
	},
};

export const Empty: Story = { args: { items: [] } };

export const ManyItems: Story = {
	args: {
		items: Array.from({ length: 6 }, (_, index) =>
			terminalContent({
				command: `bun test packages/billing/src/part-${index + 1}.test.ts`,
			}),
		),
	},
};

export const LongContentNarrow: Story = {
	args: {
		items: [
			{ type: "text", text: `${LONG_SENTENCE} ${LONG_WORD}` },
			{ ...longTerminalContent, command: `cat ${LONG_PATH}` },
			diffContent(LONG_DIR_PATH),
		],
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongContentWide: Story = {
	args: LongContentNarrow.args,
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
