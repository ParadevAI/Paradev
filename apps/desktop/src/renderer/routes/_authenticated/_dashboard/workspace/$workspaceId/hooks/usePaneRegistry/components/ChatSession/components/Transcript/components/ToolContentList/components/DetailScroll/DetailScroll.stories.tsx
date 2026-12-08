import type { Meta, StoryObj } from "@storybook/react-vite";
import { LONG_WORD } from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../ToolCallRow/storyChecks";
import { DetailScroll } from "./DetailScroll";

function Lines({ count }: { count: number }) {
	return (
		<div className="px-3 py-2 font-mono text-xs">
			{Array.from(
				{ length: count },
				(_, index) =>
					`line ${index + 1}: the invoice job processed batch ${index + 1}`,
			).map((line) => (
				<div key={line}>{line}</div>
			))}
		</div>
	);
}

const meta = {
	component: DetailScroll,
	decorators: [paneDecorator],
	args: {
		contentKey: "short",
		scrollClassName: "rounded-lg border border-border/60 bg-background",
		children: <Lines count={4} />,
	},
} satisfies Meta<typeof DetailScroll>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Short: Story = {};

/** Taller than the cap: the bottom edge fades. */
export const Overflowing: Story = {
	args: { contentKey: "long", children: <Lines count={60} /> },
};

/** While streaming, the box follows the bottom: the top edge fades. */
export const StreamingFollowsBottom: Story = {
	args: { contentKey: "long", streaming: true, children: <Lines count={60} /> },
};

export const SummarySize: Story = {
	args: { contentKey: "long", size: "summary", children: <Lines count={60} /> },
};

export const UnbrokenWordNarrow: Story = {
	args: {
		contentKey: "word",
		children: (
			<div className="whitespace-pre-wrap break-words px-3 py-2 font-mono text-xs">
				{LONG_WORD}
			</div>
		),
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
