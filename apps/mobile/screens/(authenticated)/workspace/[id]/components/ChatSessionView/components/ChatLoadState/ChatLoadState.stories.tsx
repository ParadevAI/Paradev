import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { ChatLoadState } from "./ChatLoadState";

const meta = {
	title: "workspace/ChatLoadState",
	component: ChatLoadState,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[320px] w-full">
				<Story />
			</View>
		),
	],
	args: { empty: true, loading: true },
} satisfies Meta<typeof ChatLoadState>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Shows after the load has taken 500 ms. */
export const SlowLoad: Story = {};
