import type { Meta, StoryObj } from "@storybook/react-native";
import type { ServerThread } from "@superset/cloud-client";
import { View } from "react-native";
import { action } from "storybook/actions";
import { SCREENSHOT_IMAGE } from "@/.rnstorybook/fixtures/images";
import { CommentRow } from "./CommentRow";

type Comment = ServerThread["comments"][number];

const HUMAN: Comment = {
	id: "comment-1",
	body: "The rollout table says 10% on day one, but the plan above says everyone. Which one is right?",
	authorKind: "human",
	authorUserId: "user-avi",
	authorName: "Avi Peltz",
	authorImage: null,
	agentLabel: null,
	attachments: [],
	createdAt: new Date("2026-11-28T17:42:00Z"),
};

const AGENT: Comment = {
	...HUMAN,
	id: "comment-2",
	body: "Everyone. I removed the 10% row and moved the ramp plan to the appendix.",
	authorKind: "agent",
	agentLabel: "Claude",
	createdAt: new Date("2026-11-28T17:45:00Z"),
};

const meta = {
	title: "pages/CommentRow",
	component: CommentRow,
	args: { comment: HUMAN },
	render: (args) => (
		<View className="w-full">
			<CommentRow {...args} />
		</View>
	),
} satisfies Meta<typeof CommentRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Read only: no reply or resolve actions. */
export const Person: Story = {};

export const Agent: Story = { args: { comment: AGENT } };

/** The first comment of an open thread, with Reply and Resolve. */
export const WithActions: Story = {
	args: { onReply: action("reply"), onToggleResolved: action("resolve") },
};

export const Resolved: Story = {
	args: {
		resolved: true,
		onReply: action("reply"),
		onToggleResolved: action("reopen"),
	},
};

/** A reply in a thread: no avatar, pushed in under the first comment. */
export const Reply: Story = { args: { comment: AGENT, indented: true } };

export const LongName: Story = {
	args: {
		comment: {
			...HUMAN,
			authorName: "Maximilian Alexander Featherstonehaugh-Montgomery",
		},
	},
};

export const WithImages: Story = {
	args: {
		comment: {
			...HUMAN,
			body: "The table is cut off on my phone, in both orientations.",
			attachments: ["portrait.png", "landscape.png"].map((name) => ({
				fileId: name,
				name,
				contentType: "image/png",
				url: SCREENSHOT_IMAGE,
			})),
		},
	},
};
