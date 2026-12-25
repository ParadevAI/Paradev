import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { PullRequestCommentThread } from "./PullRequestCommentThread";

const meta = {
	component: PullRequestCommentThread,
	decorators: [
		(Story) => (
			<div className="w-[36rem] [container-type:inline-size]">
				<Story />
			</div>
		),
	],
	args: {
		isResolved: false,
		onReply: fn(),
		onResolveChange: fn(),
		comments: [
			{
				id: "21",
				authorLogin: "build-bot",
				body: `Bundle size changes

| Package | Status | Change |
| :--- | :---: | ---: |
| Desktop renderer | **Review** | +12 kB |
| Host service | Passed | −4 kB |`,
			},
		],
	},
} satisfies Meta<typeof PullRequestCommentThread>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AlignedColumns: Story = {
	play: async ({ canvas }) => {
		const table = canvas.getByRole("table");
		const frame = table.parentElement;
		if (!frame) throw new Error("Missing table container");
		const header = canvas.getByRole("row", { name: "Package Status Change" });
		await expect(header.getBoundingClientRect().width).toBeGreaterThanOrEqual(
			frame.clientWidth - 1,
		);
	},
};
