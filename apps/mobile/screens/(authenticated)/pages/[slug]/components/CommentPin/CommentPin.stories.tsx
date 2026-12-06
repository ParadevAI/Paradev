import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { CommentPin } from "./CommentPin";

const POINT = { x: 120, y: 80 };

const meta = {
	title: "pages/CommentPin",
	component: CommentPin,
	parameters: { fullBleed: true },
	args: {
		point: POINT,
		stackIndex: 0,
		initials: "AP",
		resolved: false,
		active: false,
		onPress: action("open thread"),
	},
	render: (args) => (
		<View className="bg-muted relative mx-4 h-40">
			<CommentPin {...args} />
		</View>
	),
} satisfies Meta<typeof CommentPin>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const Resolved: Story = { args: { resolved: true } };

export const Active: Story = { args: { active: true } };

/** No name to take initials from. */
export const NoInitials: Story = { args: { initials: "" } };

/** Three threads on the same spot fan out to the right. */
export const Stacked: Story = {
	render: (args) => (
		<View className="bg-muted relative mx-4 h-40">
			<CommentPin {...args} initials="AP" stackIndex={0} />
			<CommentPin {...args} initials="KH" resolved stackIndex={1} />
			<CommentPin {...args} initials="SP" stackIndex={2} />
		</View>
	),
};
