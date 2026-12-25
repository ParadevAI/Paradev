import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { CommentThread } from "./CommentThread";

const meta = {
	component: CommentThread,
	decorators: [
		(Story) => (
			<div className="w-96 [container-type:inline-size]">
				<Story />
			</div>
		),
	],
	args: {
		isResolved: false,
		onReply: fn(),
		onSetResolved: fn(),
		replyToCommentId: 17,
		comments: [
			{
				id: "17",
				authorLogin: "alex",
				body: `| File | Coverage |
| --- | ---: |
| \`apps/desktop/src/renderer/components/CommentMarkdown/components/CommentCodeBlock/CommentCodeBlock.tsx\` | 94% |
| \`index.ts\` | 100% |`,
			},
		],
	},
} satisfies Meta<typeof CommentThread>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LongCodeInTable: Story = {
	play: async ({ canvas }) => {
		const path = canvas.getByText(/apps\/desktop/);
		await expect(path.getClientRects()).toHaveLength(1);
		const coverage = canvas.getByRole("cell", { name: "94%" });
		await expect(path.getBoundingClientRect().right).toBeLessThanOrEqual(
			coverage.getBoundingClientRect().left,
		);
		const frame = canvas.getByRole("table").parentElement;
		if (!frame) throw new Error("Missing table container");
		await expect(frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
		await expect(getComputedStyle(frame).overflowX).toBe("auto");
	},
};
