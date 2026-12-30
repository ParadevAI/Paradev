import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { WaitNotice } from "./WaitNotice";

const meta = {
	title: "workspace/WaitNotice",
	component: WaitNotice,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[480px] w-full">
				<Story />
			</View>
		),
	],
	args: { slow: false },
} satisfies Meta<typeof WaitNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A terminal, or a session whose kind is not known yet. */
export const Default: Story = {};

export const Chat: Story = { args: { label: "Loading chat" } };

/** After 45 seconds. */
export const TakingLong: Story = {
	args: { label: "Loading chat", slow: true },
};
