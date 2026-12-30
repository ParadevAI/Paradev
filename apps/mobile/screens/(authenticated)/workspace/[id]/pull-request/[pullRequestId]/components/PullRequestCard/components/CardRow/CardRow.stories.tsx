import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { CardRow } from "./CardRow";

const meta = {
	title: "pull-request/CardRow",
	component: CardRow,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<CardRow {...args} />
		</View>
	),
	args: {
		label: "9/12 Checks Passing",
		subLabel: "3 Running",
		onPress: action("press"),
	},
} satisfies Meta<typeof CardRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const SingleLine: Story = {
	args: { label: "All Checks Passed", subLabel: null },
};

export const Muted: Story = {
	args: { label: "No Reviewers Assigned", subLabel: null, muted: true },
};

export const WithLeading: Story = {
	args: {
		leading: <View className="size-[26px] rounded-full bg-green-500" />,
	},
};

export const LongLabel: Story = {
	args: {
		label: "alexandra-konstantinopoulou-williamson Requested Changes",
		subLabel: "2 Waiting",
	},
};
