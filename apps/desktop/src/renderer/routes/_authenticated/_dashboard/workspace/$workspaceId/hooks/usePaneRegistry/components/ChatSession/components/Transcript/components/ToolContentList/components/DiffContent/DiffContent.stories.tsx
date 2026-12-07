import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	diffContent,
	LONG_DIR_PATH,
	LONG_PATH,
	LONG_WORD,
	longDiffContent,
} from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../../../ToolCallRow/storyChecks";
import { DiffContent } from "./DiffContent";

const meta = {
	component: DiffContent,
	decorators: [paneDecorator],
	args: { content: diffContent() },
} satisfies Meta<typeof DiffContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Modified: Story = {};

export const NewFile: Story = {
	args: { content: diffContent("/repo/src/cart/discount.ts", null) },
};

export const DeletedFile: Story = {
	args: {
		content: {
			...diffContent(
				"/repo/src/cart/legacy.ts",
				"export const legacy = true;\n",
				"",
			),
			deleted: true,
		},
	},
};

export const ManyChanges: Story = { args: { content: longDiffContent() } };

export const Streaming: Story = {
	args: { content: longDiffContent(), streaming: true },
};

export const LongLinesNarrow: Story = {
	args: {
		content: diffContent(
			LONG_DIR_PATH,
			"const label = 'short';\n",
			`const label = '${LONG_WORD}${LONG_WORD}';\n`,
		),
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongLinesWide: Story = {
	args: LongLinesNarrow.args,
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

/** Known bug: a long file name pushes the copy button and stats out of the card. */
export const LongFileNameNarrow: Story = {
	args: { content: diffContent(LONG_PATH) },
	parameters: { paneWidth: NARROW_PANE },
};
