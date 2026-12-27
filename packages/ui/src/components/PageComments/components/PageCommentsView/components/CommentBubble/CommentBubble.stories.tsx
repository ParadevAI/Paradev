import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { CommentBubble } from "./CommentBubble";

const meta = {
	title: "Page comments/Pin",
	component: CommentBubble,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background p-6">
				<div className="relative h-24 w-72 rounded-md bg-white">
					<Story />
				</div>
			</div>
		),
	],
	args: {
		point: { x: 40, y: 60 },
		initials: "ID",
		count: 1,
		resolved: false,
		active: false,
		onClick: fn(),
	},
} satisfies Meta<typeof CommentBubble>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One comment: the author's initials. */
export const Initials: Story = {};

/** A thread with replies shows how many comments it has. */
export const ReplyCount: Story = { args: { count: 5 } };

/** The thread whose card is open. */
export const Active: Story = { args: { active: true } };

/** A request to remove what it points at. */
export const RemovalRequest: Story = {
	args: { intent: "delete", initials: "PN" },
};

export const ActiveRemovalRequest: Story = {
	args: { intent: "delete", initials: "PN", active: true },
};

/** Three threads on one spot fan out along a row. */
export const Stacked: Story = {
	render: (args) => (
		<>
			<CommentBubble {...args} stackIndex={0} />
			<CommentBubble {...args} stackIndex={1} initials="SR" count={3} />
			<CommentBubble {...args} stackIndex={2} initials="PN" intent="delete" />
		</>
	),
};
