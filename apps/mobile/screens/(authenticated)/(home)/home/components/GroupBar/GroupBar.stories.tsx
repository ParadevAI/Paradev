import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { GroupBar } from "./GroupBar";

const meta = {
	title: "home/GroupBar",
	component: GroupBar,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-14 w-full justify-center pl-6">
				<Story />
				<Text>Fix relay reconnect</Text>
			</View>
		),
	],
	args: { span: { color: "#3b82f6", joinTop: false, joinBottom: false } },
} satisfies Meta<typeof GroupBar>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A group of one row: both ends are free. */
export const SingleRow: Story = {};

export const FirstRow: Story = {
	args: { span: { color: "#3b82f6", joinTop: false, joinBottom: true } },
};

export const MiddleRow: Story = {
	args: { span: { color: "#3b82f6", joinTop: true, joinBottom: true } },
};

export const LastRow: Story = {
	args: { span: { color: "#3b82f6", joinTop: true, joinBottom: false } },
};
